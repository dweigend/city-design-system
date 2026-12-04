import { createStreamPlayback } from '$lib/core/stream-playback';

/** Connects a stream cursor to StageView.frameWork without scheduling frames itself. */
export function createStagePlayback(
	intervalS: number,
	show: (index: number) => void,
	rate: (index: number) => number = () => 1
) {
	let cursor = createStreamPlayback(intervalS);
	let snapshot = $state.raw(cursor.read());
	let work = $state.raw<{ run: () => boolean }>();

	function publish() {
		const next = cursor.read();
		if (next.index !== snapshot.index) show(next.index);
		snapshot = next;
		if (!next.needsFrame) {
			work = undefined;
		} else if (!work) {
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
	}

	return {
		get snapshot() {
			return snapshot;
		},
		get work() {
			return work;
		},
		setAvailable(length: number, done: boolean) {
			cursor.setAvailable(length, done);
			publish();
		},
		play() {
			cursor.play();
			publish();
		},
		pause() {
			cursor.pause();
			publish();
		},
		seek(index: number) {
			cursor.seek(index);
			publish();
		},
		reset(playing: boolean) {
			cursor = createStreamPlayback(intervalS);
			if (playing) cursor.play();
			work = undefined;
			snapshot = cursor.read();
		}
	};
}
