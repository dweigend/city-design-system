import { solveDrainage } from './drainage';
import { encodeMillimeters } from '../../core/polyline';

/** Solves a square bed in meters, starting at its southwest corner with X varying first.
 * Boundary nodes are open outlets and there is no imported flow. Returns detached receiver
 * indices (-1 at outlets) and contributing areas in m². Invalid dimensions or heights throw. */
export function createDrainageGrid(heights: readonly number[], spacing: number) {
	const side = Math.sqrt(heights.length);
	if (!Number.isInteger(side) || side <= 1 || !Number.isFinite(spacing) || spacing <= 0)
		throw new RangeError('Expected a square drainage grid with positive spacing');
	const bed = Int32Array.from(heights, encodeMillimeters);
	const { receiver, area } = solveDrainage(
		{ side, spacing, bed },
		/* Exact arithmetic: any valid inlet index suffices when imported flow is zero. */ 0,
		/* Exact arithmetic: the local bed has no imported area. */ 0
	);
	return { receiver, area };
}
