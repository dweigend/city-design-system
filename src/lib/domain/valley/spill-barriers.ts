import { millimetersPerMeter } from '../../core/polyline';
import { position, side, type triangle } from './catchment-grid';
import { eachNeighbor } from './drainage-grid';
import type { solveDrainage } from './drainage';

/** Prepares runoff-independent bounds at the solved barriers and along the sill receiver routes. */
export function prepareSpillBarriers({
	bed,
	basins,
	membership,
	receiver
}: ReturnType<typeof solveDrainage>) {
	const minimum = new Map<number, number>();
	const maximum = new Map<number, number>();
	for (let i = 0; i < membership.length; i++) {
		const basin = basins[membership[i]];
		if (!basin) continue;
		eachNeighbor(side, i, (neighbor) => {
			if (membership[neighbor] === membership[i]) return;
			minimum.set(neighbor, Math.max(minimum.get(neighbor) ?? -Infinity, basin.level));
		});
	}
	for (const { outlet, level } of basins) {
		minimum.set(outlet, bed[outlet]);
		for (let i = outlet; i >= 0; i = receiver[i]) {
			if ((maximum.get(i) ?? Infinity) <= level) break;
			maximum.set(i, level);
		}
	}
	const limits = [...new Set([...minimum.keys(), ...maximum.keys()])].map((index) => ({
		index,
		xy: position(index),
		lower: minimum.get(index) ?? -Infinity,
		upper: maximum.get(index) ?? Infinity
	}));
	return (height: (x: number, y: number) => number) => {
		const correction = new Float64Array(bed.length);
		for (const { index, xy, lower, upper } of limits) {
			const edited = Math.round(height(xy[0], xy[1]) * millimetersPerMeter);
			correction[index] = (Math.max(lower, Math.min(upper, edited)) - edited) / millimetersPerMeter;
		}
		return ({ a, b, c, wa, wb, wc }: ReturnType<typeof triangle>) =>
			correction[a] * wa + correction[b] * wb + correction[c] * wc;
	};
}
