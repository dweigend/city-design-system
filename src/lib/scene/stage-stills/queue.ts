/** What one still shows: nothing yet, its captured image, the live stage, a scene whose image
 * could not be captured, or a scene that failed to load. */
export type StillState = 'pending' | 'still' | 'live' | 'blank' | 'failed';

/** Where the shared stage stands: not started, capturing or waiting for scenes, parked, in a
 * still, released after its stills left reach, or without WebGPU. */
export type StillsPhase = 'idle' | 'warming' | 'ready' | 'live' | 'released' | 'unavailable';

type Entry = {
	scene: 'pending' | 'ready' | 'failed';
	image: 'none' | 'fresh' | 'stale' | 'blank';
	attempts: number;
};

/** A detached reading of the queue. `target` is the still that holds the stage. */
export type StillsSnapshot = Readonly<{
	phase: StillsPhase;
	mounted: boolean;
	target: string | undefined;
	capture: string | undefined;
	live: string | undefined;
	states: Readonly<Record<string, StillState>>;
}>;

function stillState(id: string, entry: Entry, live: string | undefined): StillState {
	if (entry.scene === 'failed') return 'failed';
	if (live === id) return 'live';
	if (entry.image === 'fresh' || entry.image === 'stale') return 'still';
	return entry.image === 'blank' ? 'blank' : 'pending';
}

/** Decides which still the one stage serves next. It takes events and holds no DOM, timer or
 * renderer: stills are captured in the order of `ids`, one per rendered frame and only within
 * reach; a live still takes the stage before any capture. */
export function createStillQueue(ids: readonly string[], captureAttempts: number) {
	const untried = /* Exact arithmetic: no capture attempted yet. */ 0;
	const entries = new Map(
		ids.map((id): [string, Entry] => [id, { scene: 'pending', image: 'none', attempts: untried }])
	);
	let near = false;
	let started = false;
	let mounted = false;
	let available = true;
	let live: string | undefined;

	function captureTarget() {
		if (!near || !available || live !== undefined) return undefined;
		return ids.find((id) => {
			const entry = entries.get(id);
			return entry?.scene === 'ready' && (entry.image === 'none' || entry.image === 'stale');
		});
	}

	function readPhase(capture: string | undefined): StillsPhase {
		if (!available) return 'unavailable';
		if (!started) return 'idle';
		if (live !== undefined) return 'live';
		const waiting = [...entries.values()].some(({ scene }) => scene === 'pending');
		if (capture !== undefined || waiting) return 'warming';
		return mounted ? 'ready' : 'released';
	}

	/** The stage opens for a capture or a live still and stays open until it expires. */
	function settle() {
		if (captureTarget() !== undefined || live !== undefined) mounted = true;
	}

	function read(): StillsSnapshot {
		const capture = captureTarget();
		return {
			phase: readPhase(capture),
			mounted,
			target: live ?? capture,
			capture,
			live,
			states: Object.fromEntries(
				[...entries].map(([id, entry]) => [id, stillState(id, entry, live)])
			)
		};
	}

	return {
		/** Reads the phase, the still that holds the stage and the state of every still. */
		read,
		/** Records that the scene of a still arrived, or that it failed to load. */
		setScene(id: string, loaded: boolean) {
			const entry = entries.get(id);
			if (!entry) throw new RangeError(`Unknown still: ${id}`);
			entry.scene = loaded ? 'ready' : 'failed';
			settle();
		},
		/** Reports whether the stills are within reach. Leaving reach ends a live still. */
		setNear(value: boolean) {
			near = value;
			if (value) started = true;
			else live = undefined;
			settle();
		},
		/** Reports a rendered frame of the capture target and whether its copy holds an image. */
		render(id: string, filled: boolean) {
			const entry = entries.get(id);
			if (!entry || id !== captureTarget()) return;
			if (filled) Object.assign(entry, { image: 'fresh', attempts: untried });
			else if (++entry.attempts >= captureAttempts) entry.image = 'blank';
		},
		/** Moves the stage into a loaded still. Other stills return to their images. */
		activate(id: string) {
			if (!available || !started || entries.get(id)?.scene !== 'ready') return;
			live = id;
			settle();
		},
		/** Returns the live still to its image. */
		release() {
			live = undefined;
			settle();
		},
		/** Marks every image as outdated, after a theme change or a clearly larger frame. */
		invalidate() {
			for (const entry of entries.values()) {
				if (entry.image === 'fresh') entry.image = 'stale';
				else if (entry.image === 'blank')
					Object.assign(entry, { image: 'none', attempts: untried });
			}
			settle();
		},
		/** Releases the parked stage once the stills stayed out of reach for the grace time. */
		expire() {
			if (!near && live === undefined) mounted = false;
		},
		/** Records that the stage cannot open. Every still keeps its text and loses its view. */
		fail() {
			available = false;
			mounted = false;
			live = undefined;
		}
	};
}
