/** Module: Moves a looping or bounded time cursor that plays, pauses and scrubs. */

/** Start values of a playhead. A snapshot is a valid set of options and continues its run. */
export type PlayheadOptions = Readonly<{
	/** Length of one lap in seconds, positive and finite. */
	durationS: number;
	/** A looping playhead wraps at the end; a bounded one stops there. Loops by default. */
	loop?: boolean;
	/** Timeline seconds per supplied second, positive and finite. Defaults to 1. */
	rate?: number;
	/** Start time in seconds. Defaults to 0. */
	timeS?: number;
	/** Whether `advance` moves the cursor. Paused by default. */
	playing?: boolean;
	/** Completed laps, a nonnegative integer. Defaults to 0. */
	lapCount?: number;
}>;

/** Detached frozen cursor state. `share` is the time as a share of the lap. A bounded playhead
 * has `ended` when it rests on its end. Pass a snapshot to `Playhead.create` to continue. */
export type PlayheadSnapshot = Readonly<
	Required<PlayheadOptions> & { share: number; ended: boolean }
>;

/** One time cursor. It holds no clock: the caller supplies every elapsed interval. */
export interface Playhead {
	/** Moves a playing cursor by `deltaS` seconds times the rate and returns whether it still
	 * plays. A paused cursor stays. A loop wraps and counts laps; a bounded cursor stops and
	 * pauses on its end. Throws RangeError for a negative or nonfinite interval. */
	advance(deltaS: number): boolean;
	/** Scrubs to a time in seconds without changing play state or lap count. A loop wraps the
	 * time into the lap; a bounded cursor clamps it. Throws RangeError for a nonfinite time. */
	setTime(timeS: number): void;
	/** Sets timeline seconds per supplied second. Throws RangeError unless positive and finite. */
	setRate(rate: number): void;
	/** Plays or pauses. Playing a bounded cursor that rests on its end restarts it at 0. */
	setPlaying(playing: boolean): void;
	/** Reads a detached frozen snapshot. */
	read(): PlayheadSnapshot;
}

function readRate(rate: number) {
	if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('invalid-rate');
	return rate;
}

function readLapCount(lapCount: number) {
	if (!Number.isSafeInteger(lapCount) || lapCount < 0) throw new RangeError('invalid-lap-count');
	return lapCount;
}

/** Splits a nonnegative time into whole laps and the rest inside the lap. */
function splitLaps(timeS: number, durationS: number) {
	let laps = Math.floor(timeS / durationS);
	let rest = timeS - laps * durationS;
	// The quotient can round across a whole number; move the rest back into the lap.
	if (rest < 0) {
		laps--;
		rest += durationS;
	}
	if (rest >= durationS) {
		laps++;
		rest = Math.max(0, rest - durationS);
	}
	return { laps, rest };
}

/**
 * Creates a paused cursor at 0 unless options say otherwise. Throws RangeError for an invalid
 * duration (`invalid-duration`), rate (`invalid-rate`), lap count (`invalid-lap-count`) or a
 * nonfinite time (`non-finite-time`). Leaves the options untouched.
 */
function create(options: PlayheadOptions): Playhead {
	const { durationS, loop = true } = options;
	if (!Number.isFinite(durationS) || durationS <= 0) throw new RangeError('invalid-duration');
	let rate = readRate(options.rate ?? 1);
	let lapCount = readLapCount(options.lapCount ?? 0);
	let playing = options.playing ?? false;

	function place(next: number) {
		if (!Number.isFinite(next)) throw new RangeError('non-finite-time');
		if (!loop) return Math.min(durationS, Math.max(0, next));
		const turns = Math.floor(next / durationS);
		return splitLaps(next - turns * durationS, durationS).rest;
	}

	let timeS = place(options.timeS ?? 0);
	const rests = () => !loop && timeS === durationS;

	function advance(deltaS: number) {
		if (!Number.isFinite(deltaS) || deltaS < 0) throw new RangeError('invalid-delta');
		if (!playing) return false;
		const target = timeS + deltaS * rate;
		if (loop) {
			const { laps, rest } = splitLaps(target, durationS);
			lapCount += laps;
			timeS = rest;
		} else {
			timeS = Math.min(durationS, target);
			playing = timeS < durationS;
		}
		return playing;
	}

	return Object.freeze({
		advance,
		setTime(next: number) {
			timeS = place(next);
		},
		setRate(next: number) {
			rate = readRate(next);
		},
		setPlaying(next: boolean) {
			if (next && rests()) timeS = place(/* Exact arithmetic: restart at the beginning. */ 0);
			playing = next;
		},
		read: () =>
			Object.freeze({
				durationS,
				loop,
				rate,
				timeS,
				playing,
				lapCount,
				share: timeS / durationS,
				ended: rests()
			})
	});
}

/** Frozen factory namespace for the time cursor. */
export const Playhead = Object.freeze({ create });
