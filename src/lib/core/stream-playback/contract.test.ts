import { expect, test } from 'bun:test';
import { createStreamPlayback } from './index';

test('waits with zero frame requests, resumes on a delayed batch, and drains at the end', async () => {
	const playback = createStreamPlayback(0.25);
	const pending: (() => void)[] = [];
	function arm() {
		if (!pending.length && playback.read().needsFrame) pending.push(frame);
	}
	function frame() {
		if (playback.advance(0.25)) arm();
	}
	playback.play();
	playback.setAvailable(2);
	arm();
	pending.shift()?.();
	expect(playback.read()).toMatchObject({ index: 1, playing: true, needsFrame: false });
	expect(pending).toHaveLength(0);

	await Promise.resolve();
	playback.setAvailable(4);
	arm();
	expect(pending).toHaveLength(1);
	pending.shift()?.();
	playback.setAvailable(4, true);
	pending.shift()?.();
	expect(playback.read()).toMatchObject({ index: 3, ended: true, playing: false });
	expect(pending).toHaveLength(0);
});

test('pausing preserves fractional time and seeking clears it', () => {
	const playback = createStreamPlayback(0.25);
	playback.setAvailable(3, true);
	playback.play();
	playback.advance(0.125);
	playback.pause();
	expect(playback.advance(1)).toBe(false);
	playback.play();
	playback.advance(0.125);
	expect(playback.read().index).toBe(1);
	playback.seek(2);
	expect(playback.read().ended).toBe(true);
	playback.play();
	expect(playback.read().index).toBe(0);
});

test('sealing at the buffered edge clears intent even with no later frames', () => {
	const playback = createStreamPlayback(0.25);
	playback.play();
	playback.setAvailable(1, true);
	expect(playback.read()).toMatchObject({ index: 0, ended: true, playing: false });
	expect(() => playback.setAvailable(2)).toThrow('invalid-stream-length');
});
