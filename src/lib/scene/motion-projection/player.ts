import { defaults } from '../../../config/motion-projection';
import { Playhead } from '../../core/playhead';
import { readScore, type Score, type ScoreObservation } from '../../domain/motion-score';

/** A task for the stage's frame loop. The stage calls `run` at the start of each frame and
 * stops when it returns false. */
export type MotionWork = Readonly<{ run: () => boolean }>;

/** Detached state of a player. `playing` is the reader's intent; `running` is true while frames
 * are requested, which also needs the view to be visible. `work` is defined exactly while
 * running, and is a new object each time running starts. */
export type MotionPlayerState = Readonly<{
	playing: boolean;
	running: boolean;
	timeS: number;
	share: number;
	durationS: number;
	rate: number;
	reducedMotion: boolean;
	work: MotionWork | undefined;
}>;

export type MotionPlayerOptions = Readonly<{
	score: Score;
	/** Receives the score reading whenever the shown time changes. */
	onObservation: (observation: ScoreObservation) => void;
	/** Receives the state after every change, including each played frame. */
	onState?: (state: MotionPlayerState) => void;
	/** Start playing without a request. Defaults to true and never applies under reduced motion. */
	autoplay?: boolean;
	/** Overrides the reader's motion preference. By default the player follows the
	 * `prefers-reduced-motion` media query where one exists. */
	reducedMotion?: boolean;
	/** Monotonic clock in milliseconds. Defaults to `performance.now`. */
	now?: () => number;
}>;

/** Plays one score: a playhead, a clock, and the frame work that connects them. */
export type MotionPlayer = Readonly<{
	/** Plays on request, also under reduced motion. A bounded score at its end restarts. */
	play(): void;
	pause(): void;
	/** Scrubs to a time in seconds and reports the reading, playing or not. */
	setTime(timeS: number): void;
	/** Sets score seconds per second. Throws RangeError unless positive and finite. */
	setRate(rate: number): void;
	/** Tells the player whether its view can be seen. Hidden players request no frames and
	 * resume where they stopped. */
	setVisible(visible: boolean): void;
	read(): MotionPlayerState;
	/** Reads the score at the shown time. */
	readObservation(): ScoreObservation;
	/** Stops requesting frames and stops following the motion preference. Idempotent. */
	delete(): void;
}>;

const msPerS = /* Exact arithmetic: milliseconds per second. */ 1000;
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function readPreference(onChange: (reduced: boolean) => void) {
	const query = typeof matchMedia === 'function' ? matchMedia(reducedMotionQuery) : undefined;
	if (!query) return { reduced: false, delete: () => {} };
	const listen = ({ matches }: MediaQueryListEvent) => onChange(matches);
	query.addEventListener('change', listen);
	return { reduced: query.matches, delete: () => query.removeEventListener('change', listen) };
}

/**
 * Creates a player for one score. Under reduced motion it rests on the score's still share and
 * moves only on request; otherwise it starts at 0 and plays unless `autoplay` is false. It owns
 * no frame loop: while running it offers `work` for the stage to run, and while paused, hidden
 * or ended it offers none, so an idle player costs no frames. Each run of the work advances the
 * playhead by the elapsed clock time, at most the configured interval. Frames are due one whole
 * capped interval apart, so a faster display skips callbacks and the configured rate holds over
 * any run of frames. Callbacks run synchronously inside the call that caused them, never during
 * creation.
 */
export function createMotionPlayer(options: MotionPlayerOptions): MotionPlayer {
	const { score, onObservation, onState } = options;
	const now = options.now ?? (() => performance.now());
	const intervalMs = msPerS / defaults.motionMaxFrameRateHz;
	// A callback may take a frame this much before it is due, which absorbs display jitter.
	const earlyMs = (1 - defaults.motionFrameSlackShare) * intervalMs;
	const playhead = Playhead.create({ durationS: score.durationS, loop: score.loop });
	let visible = true;
	let requested = false;
	let work: MotionWork | undefined;
	let lastMs = now();
	let dueMs = lastMs + intervalMs;

	const preference =
		options.reducedMotion === undefined
			? readPreference(follow)
			: { reduced: options.reducedMotion, delete: () => {} };
	let reducedMotion = preference.reduced;
	if (reducedMotion) playhead.setTime(score.stillShare * score.durationS);
	else playhead.setPlaying(options.autoplay ?? true);
	settle();

	function read(): MotionPlayerState {
		const { playing, timeS, share, durationS, rate } = playhead.read();
		return {
			playing,
			running: work !== undefined,
			timeS,
			share,
			durationS,
			rate,
			reducedMotion,
			work
		};
	}

	function report() {
		onObservation(readScore(score, playhead.read().timeS));
		onState?.(read());
	}

	function step() {
		const nowMs = now();
		if (nowMs < dueMs - earlyMs) return true;
		// Due times advance by whole intervals, so a frame taken early never raises the rate.
		// A late frame restarts the schedule instead of being caught up.
		dueMs = Math.max(dueMs + intervalMs, nowMs);
		const elapsedMs = Math.max(0, nowMs - lastMs);
		lastMs = nowMs;
		const playing = playhead.advance(Math.min(elapsedMs, defaults.motionMaxFrameDeltaMs) / msPerS);
		if (!playing) settle();
		report();
		return playing;
	}

	/** Offers work exactly while the playhead plays in a visible view. */
	function settle() {
		const running = playhead.read().playing && visible;
		if (running === (work !== undefined)) return;
		if (!running) {
			work = undefined;
			return;
		}
		lastMs = now();
		dueMs = lastMs + intervalMs;
		const self: MotionWork = Object.freeze({ run: () => work === self && step() });
		work = self;
	}

	function change(action: () => void) {
		action();
		settle();
		onState?.(read());
	}

	/** A reader who asked to play keeps playing; unrequested motion rests on the still. */
	function follow(reduced: boolean) {
		reducedMotion = reduced;
		if (!reduced || requested) {
			onState?.(read());
			return;
		}
		playhead.setPlaying(false);
		playhead.setTime(score.stillShare * score.durationS);
		settle();
		report();
	}

	return Object.freeze({
		play() {
			requested = true;
			change(() => playhead.setPlaying(true));
		},
		pause() {
			requested = false;
			change(() => playhead.setPlaying(false));
		},
		setTime(timeS: number) {
			playhead.setTime(timeS);
			report();
		},
		setRate: (rate: number) => change(() => playhead.setRate(rate)),
		setVisible(next: boolean) {
			change(() => (visible = next));
		},
		read,
		readObservation: () => readScore(score, playhead.read().timeS),
		delete() {
			preference.delete();
			playhead.setPlaying(false);
			work = undefined;
		}
	});
}
