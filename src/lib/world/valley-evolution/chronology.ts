import { readSweep, type SweepRecord } from '../../domain/sweep-record';
import type { EvolutionGrid } from './window';

export function readChronology(
	record: SweepRecord,
	layout: EvolutionGrid,
	water: Float64Array,
	x: number,
	y: number,
	year: number
) {
	const [column, row] = layout.coordinates(x, y);
	const index = layout.index(Math.round(column), Math.round(row));
	const visit = readSweep(record, index, year);
	const left = Math.floor(column);
	const bottom = Math.floor(row);
	const u = column - left;
	const v = row - bottom;
	let coverage = 0;
	let age = 0;
	let level = 0;
	for (let dy = 0; dy <= 1; dy++) {
		for (let dx = 0; dx <= 1; dx++) {
			const weight = (dx === 0 ? 1 - u : u) * (dy === 0 ? 1 - v : v);
			if (weight === 0) continue;
			const cell = layout.index(left + dx, bottom + dy);
			const nearby = readSweep(record, cell, year);
			if (!nearby || nearby.event) continue;
			coverage += weight;
			age += weight * (year - nearby.leaveYear);
			level += weight * water[cell];
		}
	}
	return {
		index,
		visit,
		coverage,
		age: coverage > 0 ? age / coverage : 0,
		level: coverage > 0 ? level / coverage : undefined
	};
}
