import { readVertexMean, type Vec2 } from '../../core/geometry';
import type { FineCell } from '../cell-space';

/** Average of the frontage side midpoints, the point the entrance seeks. */
export function frontageCentre(segments: readonly (readonly [Vec2, Vec2])[]): Vec2 {
	return readVertexMean(segments.map(([[ax, ay], [bx, by]]) => [(ax + bx) / 2, (ay + by) / 2]));
}

/** The selected frontage midpoint in meters, evaluated at zero wall offset. */
export function readEntranceMidpoint({ quad }: FineCell, index: number): Vec2 {
	const [a, b] = [quad[index], quad[(index + 1) % quad.length]];
	const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
	const length = Math.hypot(dx, dy);
	// Keep the wall sampler's arithmetic, including signed zero.
	return [a[0] + dx * (1 / 2) + (dy / length) * 0, a[1] + dy * (1 / 2) - (dx / length) * 0];
}
