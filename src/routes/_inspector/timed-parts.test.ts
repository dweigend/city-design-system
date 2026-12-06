import { expect, test } from 'bun:test';
import type { Drawable } from '$lib/scene/surface';
import { createTimedPartEncoder, createTimedParts } from './timed-parts';

const parts: Drawable[] = ['terrain', 'house', 'bridge'].map((id) => ({
	id,
	color: '--ink',
	finish: 'matte',
	shape: { kind: 'mesh', positions: [0, 0, 0, 0, 1, 0, 1, 0, 0], indices: [0, 1, 2] }
}));

test('transferred batches match full frames and reuse part identity through a gap', () => {
	const encoder = createTimedPartEncoder();
	const timeline = createTimedParts();
	const frames = [[0, 1], [0, 1, 2], [0], [0, 1]];
	const read = (year: number) =>
		timeline.drawables
			.filter(({ time }) => year >= time.born && year < (time.died ?? Infinity))
			.map(({ id }) => id);
	function deliver() {
		const changes = encoder.drain();
		timeline.append(structuredClone(changes, { transfer: [changes.buffer] }), (id) => parts[id]);
		expect(changes.byteLength).toBe(0);
	}

	encoder.capture(frames[0], 0);
	deliver();
	expect(read(0)).toEqual(['terrain', 'house']);
	const terrain = timeline.drawables[0];
	for (const [year, indices] of frames.entries()) {
		if (year > 0) encoder.capture(indices, year);
	}
	deliver();
	for (const year of [3, 0, 2, 1])
		expect(read(year)).toEqual(frames[year].map((id) => parts[id].id));
	expect(timeline.drawables[0]).toBe(terrain);
	const [first, second] = timeline.drawables.filter(({ id }) => id === 'house');
	expect(first.time).toEqual({ born: 0, died: 2 });
	expect(second.time).toEqual({ born: 3 });
	expect(first.shape).toBe(second.shape);
	expect(encoder.drain()).toHaveLength(0);
});

test('out-of-order geological batches leave the active growth interval intact', () => {
	const encoder = createTimedPartEncoder();
	const timeline = createTimedParts();
	encoder.capture([0], 0);
	encoder.captureInterval([1], -1, 0);
	encoder.captureInterval([2], -2, -1);
	encoder.capture([0], 1);
	timeline.append(encoder.drain(), (id) => parts[id]);
	expect(timeline.drawables.map(({ time }) => time)).toEqual([
		{ born: 0 },
		{ born: -1, died: 0 },
		{ born: -2, died: -1 }
	]);
});

test('a pure reorder and later insertions preserve the exact order of every frame', () => {
	const encoder = createTimedPartEncoder();
	const timeline = createTimedParts();
	const frames = [
		[0, 1],
		[1, 0],
		[2, 1, 0, 2],
		[1, 0, 2]
	];
	for (const [year, indices] of frames.entries()) {
		encoder.capture(indices, year);
		const changes = encoder.drain();
		expect(changes.length).toBeGreaterThan(0);
		timeline.append(changes, (index) => parts[index]);
	}
	for (const year of [3, 0, 2, 1]) {
		const active = timeline.sources.filter((_, index) => {
			const { born, died } = timeline.drawables[index].time;
			return year >= born && year < (died ?? Infinity);
		});
		expect(active).toEqual(frames[year]);
	}
});
