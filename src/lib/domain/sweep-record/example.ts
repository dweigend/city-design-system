import { createSweepRecord, readSweep } from './index';

export function example() {
	const grid = { origin: [0, 0] as const, bearing: 0, columns: 2, rows: 1, cell: 20 };
	const record = createSweepRecord(grid, [
		{ year: 0, distances: [-1, 1], cuts: [-3, -2] },
		{ year: 4, distances: [1, -1], cuts: [-3, -2] }
	]);
	return readSweep(record, 0, 2);
}
