/** Module: Plays an append-only stream through a caller-owned frame loop. */
import { Playhead } from '../playhead';

const start = /* Exact arithmetic: a cursor starts at frame zero and time zero. */ 0;

/**
 * Creates a paused, zero-based frame cursor. Supply a positive, finite interval in seconds.
 * Open streams suspend work at the last available frame while retaining the play intent.
 * Appending frames re-arms work. Sealing the stream stops playback at the last frame.
 * Once sealed, the length is fixed. Clear the stream by creating a fresh cursor.
 */
export function createStreamPlayback(intervalS: number) {
	const clock = Playhead.create({ durationS: intervalS, loop: false });
	let index = start;
	let length = 0;
	let sealed = false;
	let playing = false;
	const last = () => Math.max(start, length - 1);
	const ended = () => sealed && index === last();
	const needsFrame = () => playing && index < last();

	return {
		/** Publishes a nondecreasing total of available frames and optionally seals the stream. */
		setAvailable(total: number, done = false) {
			if (!Number.isSafeInteger(total) || total < length || (sealed && total !== length))
				throw new RangeError('invalid-stream-length');
			length = total;
			sealed ||= done;
			if (ended()) playing = false;
		},
		/** Plays from the cursor or replays from the start on a sealed endpoint. */
		play() {
			if (ended()) index = start;
			playing = !ended();
		},
		/** Pauses and keeps the fractional progress to the next frame. */
		pause() {
			playing = false;
		},
		/** Seeks to an available frame, clamps integer indices, and pauses. */
		seek(target: number) {
			if (!Number.isSafeInteger(target)) throw new RangeError('invalid-stream-index');
			index = Math.max(start, Math.min(last(), target));
			clock.setTime(start);
			playing = false;
		},
		/** Consumes seconds from the frame source, advancing at most one visible frame per call.
		 * Waiting and paused time do not count. Returns whether to request another frame. */
		advance(deltaS: number) {
			if (!needsFrame()) return false;
			clock.setPlaying(true);
			if (!clock.advance(deltaS)) {
				clock.setTime(start);
				index++;
				if (ended()) playing = false;
			}
			return needsFrame();
		},
		/** Reads detached cursor and scheduling state. */
		read: () => ({ index, length, playing, ended: ended(), needsFrame: needsFrame() })
	};
}
