import { isFiniteVector, type Vec2 } from '../../core/geometry';
import { createPolygonIndex } from '../../core/polygon-index';
import { touchesObstacle } from './corridor';
import type { RailObstacle } from './types';

type Eligible = (obstacle: RailObstacle) => boolean;

function obstacleIndex(obstacles: readonly RailObstacle[]) {
	// Keep the narrow phase available for callers that supply a point or edge outline.
	const rings = obstacles.every(
		({ outline }) => outline.length >= 3 && outline.every((point) => isFiniteVector(point, 2))
	);
	return rings
		? createPolygonIndex(obstacles.map((obstacle, i) => ({ ...obstacle, id: String(i) })))
		: null;
}

/** Reuses one broad phase for guideways, piers and platforms in the same survey. */
export function createObstacleCheck(obstacles: readonly RailObstacle[] = []) {
	let index: ReturnType<typeof obstacleIndex> | undefined;
	return (a: Vec2, b: Vec2, radius: number, eligible?: Eligible) => {
		if (index === undefined) index = obstacleIndex(obstacles);
		const touches = (obstacle: RailObstacle) =>
			(!eligible || eligible(obstacle)) && touchesObstacle(a, b, obstacle, radius);
		// Bounds expanded by the capsule radius include endpoint, edge and corner contacts.
		return index ? index.someCandidate([a, b], touches, radius) : obstacles.some(touches);
	};
}

export type ObstacleCheck = ReturnType<typeof createObstacleCheck>;
