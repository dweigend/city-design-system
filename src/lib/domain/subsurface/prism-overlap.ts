import type { Bounds3 } from '../../core/geometry';
import {
	hitsPrism,
	readFootprint,
	readObstacleMargin,
	type SubsurfaceObstacle
} from './obstacle-shapes';

export function readPrismOverlap(
	bounds: Bounds3,
	obstacle: SubsurfaceObstacle,
	margin: number,
	footprint?: ReturnType<typeof readFootprint>['ring']
) {
	const { min, max } = bounds;
	const clearanceM = readObstacleMargin(obstacle, margin, margin);
	if (
		min.some(
			(low, axis) =>
				low > obstacle.bounds.max[axis] + clearanceM ||
				max[axis] < obstacle.bounds.min[axis] - clearanceM
		)
	)
		return false;
	const { ring } = readFootprint(bounds, footprint);
	if (obstacle.axis) {
		const { start, end, radiusM } = obstacle.axis;
		return hitsPrism(start, end, bounds, ring, radiusM + clearanceM);
	}
	const other = readFootprint(obstacle.bounds, obstacle.footprint).ring;
	// Plan edges at elevations in the two intervals overlap iff their vertical prisms do.
	const z = Math.max(min[2], obstacle.bounds.min[2]);
	const gap = Math.max(0, z - Math.min(max[2], obstacle.bounds.max[2]));
	const planarClearance = Math.sqrt(Math.max(0, clearanceM ** 2 - gap ** 2));
	const planBounds: Bounds3 = { min: [min[0], min[1], z], max: [max[0], max[1], z] };
	return (
		other.some((point, i) =>
			hitsPrism(
				[...point, z],
				[...other[(i + 1) % other.length], z],
				planBounds,
				ring,
				planarClearance
			)
		) ||
		ring.some((point, i) =>
			hitsPrism(
				[...point, z],
				[...ring[(i + 1) % ring.length], z],
				{
					min: [obstacle.bounds.min[0], obstacle.bounds.min[1], z],
					max: [obstacle.bounds.max[0], obstacle.bounds.max[1], z]
				},
				other,
				planarClearance
			)
		)
	);
}
