import { createStreamPlayback } from '$lib/core/stream-playback';

/** Connects a stream cursor to StageView.frameWork without scheduling frames itself. */
export function createStagePlayback(
	intervalS: number,
	show?: (index: number) => void,
	rate: (index: number) => number = () => 1
) {
	let cursor = createStreamPlayback(intervalS);
	let snapshot = $state.raw(cursor.read());
	let work = $state.raw<{ run: () => boolean }>();
	function publish() {
		const next = cursor.read();
		if (next.index !== snapshot.index) show?.(next.index);
		snapshot = next;
		if (!next.needsFrame) work = undefined;
		if (work || !next.needsFrame) return;
		let previous = performance.now();
		const task = {
			run() {
				if (work !== task) return false;
				const now = performance.now();
				const more = cursor.advance(((now - previous) / 1000) * rate(snapshot.index));
				previous = now;
				publish();
				return more;
			}
		};
		work = task;
	}

	const control =
		<A extends unknown[]>(apply: (...args: A) => void) =>
		(...args: A) => {
			apply(...args);
			publish();
		};

	return {
		get snapshot() {
			return snapshot;
		},
		get work() {
			return work;
		},
		setAvailable: control((length: number, done?: boolean) => cursor.setAvailable(length, done)),
		play: control(() => cursor.play()),
		pause: control(() => cursor.pause()),
		seek: control((index: number) => cursor.seek(index)),
		reset(playing: boolean) {
			cursor = createStreamPlayback(intervalS);
			if (playing) cursor.play();
			work = undefined;
			snapshot = cursor.read();
		}
	};
}
