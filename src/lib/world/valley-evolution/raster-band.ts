import type { ReachStation } from '../../domain/valley';
import type { EvolutionGrid } from './window';

export function stamp(
	distances: Float64Array,
	stations: readonly ReachStation[],
	layout: EvolutionGrid,
	occupied: Uint32Array
) {
	const { cell, columns, rows } = layout.grid;
	distances.fill(Infinity);
	let occupiedCount = 0;
	let [ax, ay] = layout.coordinates(...stations[0].xy);
	for (let i = 1; i < stations.length; i++) {
		const [bx, by] = layout.coordinates(...stations[i].xy);
		const startWidth = stations[i - 1].width / 2;
		const endWidth = stations[i].width / 2;
		const radius = Math.max(startWidth, endWidth) / cell;
		const dx = bx - ax;
		const dy = by - ay;
		const inverse = 1 / (dx * dx + dy * dy);
		const left = Math.max(0, Math.ceil(Math.min(ax, bx) - radius));
		const right = Math.min(columns - 1, Math.floor(Math.max(ax, bx) + radius));
		const bottom = Math.max(0, Math.ceil(Math.min(ay, by) - radius));
		const top = Math.min(rows - 1, Math.floor(Math.max(ay, by) + radius));
		for (let row = bottom; row <= top; row++) {
			const py = row - ay;
			for (let column = left; column <= right; column++) {
				const px = column - ax;
				const t = Math.max(0, Math.min(1, (px * dx + py * dy) * inverse));
				const sx = px - dx * t;
				const sy = py - dy * t;
				const squared = sx * sx + sy * sy;
				if (squared > radius * radius) continue;
				const halfWidth = startWidth + t * (endWidth - startWidth);
				const index = row * columns + column;
				const bank = Math.sqrt(squared) * cell - halfWidth;
				if (bank < distances[index]) {
					if (bank < 0 && distances[index] >= 0) occupied[occupiedCount++] = index;
					distances[index] = bank;
				}
			}
		}
		ax = bx;
		ay = by;
	}
	return occupied.subarray(
		/* Exact arithmetic: the active prefix begins at index zero. */ 0,
		occupiedCount
	);
}

export function readPositiveBank(stations: readonly ReachStation[], x: number, y: number) {
	let bank = Infinity;
	for (let i = 1; i < stations.length; i++) {
		const a = stations[i - 1];
		const b = stations[i];
		const dx = b.xy[0] - a.xy[0];
		const dy = b.xy[1] - a.xy[1];
		const px = x - a.xy[0];
		const py = y - a.xy[1];
		const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
		const sx = px - t * dx;
		const sy = py - t * dy;
		const distance = Math.sqrt(sx * sx + sy * sy) - (a.width + t * (b.width - a.width)) / 2;
		bank = Math.min(bank, distance);
	}
	return Math.max(0, bank);
}
