type Idle = Readonly<{
	/** Asks for one call while the main thread is idle and returns how to withdraw the request. */
	request: (run: () => void) => () => void;
}>;

type Events = Readonly<{
	/** Opens the scenes. Called at most once. */
	start: () => void;
	/** Reports reach once the scenes were started. */
	onNear: (near: boolean) => void;
	/** Reports whether an idle call is waiting, which the page shows as loading. */
	onWaiting: (waiting: boolean) => void;
}>;

/** Starts the explainers once: after they came within reach and the main thread went idle, and
 * only if they are still within reach at that moment. A reader who leaves before the idle call
 * withdraws it, and coming back asks again. */
export function createReach(idle: Idle, { start, onNear, onWaiting }: Events) {
	let near = false;
	let started = false;
	let withdraw: (() => void) | undefined;

	function setWaiting(next: (() => void) | undefined) {
		withdraw = next;
		onWaiting(next !== undefined);
	}

	function begin() {
		setWaiting(undefined);
		// The page may have moved on while the request waited.
		if (!near) return;
		started = true;
		start();
		onNear(true);
	}

	function drop() {
		withdraw?.();
		if (withdraw) setWaiting(undefined);
	}

	return {
		/** Reports whether the explainers are within reach of a visible viewport. */
		setNear(value: boolean) {
			near = value;
			if (started) onNear(value);
			else if (!value) drop();
			else if (!withdraw) setWaiting(idle.request(begin));
		},
		/** Withdraws a waiting idle call when the page goes away. */
		close: drop
	};
}

/** The vertical root margin that reaches `viewports` viewport heights beyond the viewport, in
 * CSS pixels of the current viewport height. */
export function readReachMargin(viewportHeightPx: number, viewports: number) {
	return `${Math.round(viewportHeightPx * viewports)}px 0px`;
}
