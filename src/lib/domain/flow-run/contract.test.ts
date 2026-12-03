import { expect, test } from 'bun:test';
import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain, readFlow, readFlowAt } from './index';
import { example } from './example';

test('cuts each edge into equal segments that meet exactly at vertices', () => {
	const { run } = example();
	expect(run.lengthM).toBe(14);
	expect(run.segments.map(({ distanceM }) => distanceM)).toEqual([1, 3, 5, 7, 9, 11, 13]);
	expect(run.segments.map(({ lengthM }) => lengthM)).toEqual([2, 2, 2, 2, 2, 2, 2]);
	// The fourth segment ends on the bend and the fifth starts there, with one shared value.
	expect(run.segments[3].to).toEqual([8, 0, 0]);
	expect(run.segments[4].from).toBe(run.segments[3].to);
	expect(run.segments[6].to).toEqual([8, 6, 0]);
	// A short edge still gets one segment; a long target never merges across a vertex.
	const coarse = createFlowRun({ id: 'coarse', points: run.points, segmentLengthM: 50 });
	expect(coarse.segments.map(({ lengthM }) => lengthM)).toEqual([8, 6]);
});

test('lights the segments behind each head and places the heads on the run', () => {
	const { flow } = example();
	// Heads sit 1 m and 9 m from the source; each pulse fades linearly over 4 m behind its head.
	expect(flow.intensities).toEqual([1, 0, 0, 0.5, 1, 0, 0]);
	expect(flow.heads).toEqual([
		{ distanceM: 1, point: [1, 0, 0] },
		{ distanceM: 9, point: [8, 1, 0] }
	]);
});

test('repeats after one spacing, and a backward train starts from the last point', () => {
	const { run, train } = example();
	expect(readFlow(run, train, 1.125)).toEqual(readFlow(run, train, 0.125));
	expect(readFlow(run, train, -0.875)).toEqual(readFlow(run, train, 0.125));
	const back = createPulseTrain({ ...train, direction: 'backward' });
	const flow = readFlow(run, back, 0.125);
	expect(flow.intensities).toEqual([0, 0, 1, 0.5, 0, 0, 1]);
	expect(flow.heads).toEqual([
		{ distanceM: 13, point: [8, 5, 0] },
		{ distanceM: 5, point: [5, 0, 0] }
	]);
});

test('the default profile rises from a dark head and fades to a dark tail', () => {
	const { run } = example();
	const train = createPulseTrain({ spacingM: 14, lengthM: 14 });
	const { intensities } = readFlow(run, train, 0.999);
	expect(Math.max(...intensities)).toBeGreaterThan(0.8);
	expect(intensities.every((value) => value >= 0 && value <= 1)).toBe(true);
	// The segment nearest the head is still rising; the one at the tail has faded out.
	expect(intensities[6]).toBeLessThan(intensities[5]);
	expect(intensities[0]).toBeLessThan(intensities[1]);
});

test('reads one position like the segment whose middle lies there, in both directions', () => {
	const { run, train } = example();
	const back = createPulseTrain({ ...train, direction: 'backward' });
	for (const each of [train, back]) {
		const { intensities } = readFlow(run, each, 0.125);
		expect(run.segments.map(({ distanceM }) => readFlowAt(run, each, 0.125, distanceM))).toEqual([
			...intensities
		]);
	}
	// Half a meter behind the head, an eighth of the 4 m fade has passed.
	expect(readFlowAt(run, train, 0.125, 0.5)).toBe(0.875);
	expect(() => readFlowAt(run, train, 0.125, NaN)).toThrow('non-finite-distance');
});

test('a profile is an open curve of intensities, checked when the train is created', () => {
	const closed = defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.5, value: 1 }
	]);
	expect(() => createPulseTrain({ spacingM: 4, lengthM: 2, profile: closed })).toThrow(
		'closed-profile'
	);
	for (const value of [1.5, -0.25]) {
		const outside = defineCurve(
			[
				{ at: 0, value },
				{ at: 1, value: 0 }
			],
			{ closed: false }
		);
		expect(() => createPulseTrain({ spacingM: 4, lengthM: 2, profile: outside })).toThrow(
			'profile-outside-unit-range'
		);
	}
});

test('points made while cutting an edge are frozen like its vertices', () => {
	const { run } = example();
	expect(run.segments.every(({ from, to }) => Object.isFrozen(from) && Object.isFrozen(to))).toBe(
		true
	);
});

test('rejects degenerate runs and pulses that overlap, and detaches from its input', () => {
	expect(() => createFlowRun({ id: 'short', points: [[0, 0, 0]] })).toThrow(TypeError);
	expect(() => createFlowRun({ id: '', points: [] })).toThrow('missing-run-id');
	expect(() =>
		createFlowRun({
			id: 'stalled',
			points: [
				[1, 1, 1],
				[1, 1, 1]
			]
		})
	).toThrow('zero-length-edge');
	expect(() => createPulseTrain({ spacingM: 2, lengthM: 3 })).toThrow('pulse-longer-than-spacing');
	expect(() => createPulseTrain({ spacingM: 0, lengthM: 1 })).toThrow('invalid-spacing');
	const points: [number, number, number][] = [
		[0, 0, 0],
		[3, 0, 0]
	];
	const run = createFlowRun({ id: 'detached', points });
	points[1][0] = 99;
	expect(run.lengthM).toBe(3);
	expect(Object.isFrozen(run.segments)).toBe(true);
	expect(() => readFlow(run, createPulseTrain({ spacingM: 2, lengthM: 1 }), NaN)).toThrow(
		'non-finite-phase'
	);
});
