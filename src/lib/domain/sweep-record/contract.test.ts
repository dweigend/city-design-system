import { expect, test } from 'bun:test';
import { createSweepRecord, readSweep, SweepRecorder, type SweepStep } from './index';

const grid = { origin: [0, 0] as const, bearing: 0, columns: 2, rows: 1, cell: 20 };
const steps: SweepStep[] = [
	{ year: 0, distances: [-1, 1], cuts: [-2, 0] },
	{ year: 4, distances: [3, -1], cuts: [-2, -4] },
	{
		year: 8,
		distances: [-2, 2],
		cuts: [-1, -4],
		events: new Map([[1, { ordinal: 3, share: 0.75 }]]),
		beforeEvent: [-2, -1]
	},
	{ year: 12, distances: [2, 2], cuts: [-1, -4] }
];

test('replay equals an incremental record, with sub-step, repeated and event visits', () => {
	const recorder = SweepRecorder.create(grid);
	for (const step of steps) recorder.addStep(step);
	const record = recorder.read();
	expect(record).toEqual(createSweepRecord(grid, steps));
	const sparse = steps.map((step) => ({
		...step,
		occupied: Uint32Array.from(
			[...Array.from(step.distances).keys()].filter((cell) => step.distances[cell] <= 0)
		)
	}));
	expect(createSweepRecord(grid, sparse)).toEqual(record);
	expect(Array.from(record.offsets)).toEqual([0, 2, 3]);
	expect(readSweep(record, 0, 0.99)).toBeUndefined();
	expect(readSweep(record, 0, 1)).toEqual({ leaveYear: 1, deepest: -2, event: undefined });
	expect(readSweep(record, 0, 11)).toEqual({ leaveYear: 10, deepest: -2, event: undefined });
	expect(readSweep(record, 1, 7.999)).toBeUndefined();
	expect(readSweep(record, 1, 8)).toEqual({
		leaveYear: 8,
		deepest: -4,
		event: { ordinal: 3, share: 0.75 }
	});
	record.leaveYear.fill(-10);
	expect(readSweep(record, 0, 0.99)).toBeUndefined();
});

test('rejects invalid step ordering and accepts an empty record', () => {
	const recorder = SweepRecorder.create(grid);
	expect(readSweep(recorder.read(), 0, 0)).toBeUndefined();
	recorder.addStep(steps[0]);
	expect(() => recorder.addStep(steps[0])).toThrow('invalid-sweep-step');
});

test('forking preserves the active visit and allows independent departures', () => {
	const original = SweepRecorder.create({
		origin: [0, 0],
		bearing: 0,
		columns: 1,
		rows: 1,
		cell: 1
	});
	original.addStep({ year: 0, distances: [-3], cuts: [-4] });
	const branch = original.copy();
	branch.addStep({ year: 2, distances: [1], cuts: [-2] });
	expect(readSweep(branch.read(), 0, 2)).toMatchObject({ leaveYear: 1.5, deepest: -4 });
	expect(readSweep(original.read(), 0, 2)).toBeUndefined();
	original.addStep({ year: 4, distances: [1], cuts: [-2] });
	expect(readSweep(original.read(), 0, 4)?.leaveYear).toBe(3);
});
