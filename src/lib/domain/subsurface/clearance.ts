import { defaults } from '../../../config/subsurface';
import { distance, isFiniteVector, type Bounds3, type Vec3 } from '../../core/geometry';

import {
	hitsPrism,
	readObstacleMargin,
	readSegmentDistance,
	type SubsurfaceObstacle
} from './obstacle-shapes';
const axes = /* Exact arithmetic: the three world coordinate axes. */ [0, 1, 2] as const;

export function validateSubsurfaceBounds(bounds: Bounds3) {
	if (
		!isFiniteVector(bounds.min, 3) ||
		!isFiniteVector(bounds.max, 3) ||
		axes.some((axis) => bounds.min[axis] >= bounds.max[axis])
	)
		throw new RangeError('Expected finite bounds with positive dimensions');
}

function hitsBox(a: Vec3, b: Vec3, { min, max }: Bounds3, margin: number) {
	let entry = 0;
	let exit = 1;
	for (const axis of axes) {
		const low = min[axis] - margin;
		const high = max[axis] + margin;
		const delta = b[axis] - a[axis];
		if (delta === 0) {
			if (a[axis] < low || a[axis] > high) return false;
			continue;
		}
		const first = (low - a[axis]) / delta;
		const last = (high - a[axis]) / delta;
		entry = Math.max(entry, Math.min(first, last));
		exit = Math.min(exit, Math.max(first, last));
		if (entry > exit) return false;
	}
	return true;
}

export function readClearSegment(
	a: Vec3,
	b: Vec3,
	obstacles: readonly SubsurfaceObstacle[],
	margin: number,
	clearanceM?: number
) {
	return obstacles.every((obstacle) => {
		const { bounds, footprint, axis } = obstacle;
		const required = readObstacleMargin(obstacle, margin, clearanceM ?? 0);
		if (!hitsBox(a, b, bounds, required)) return true;
		if (axis) {
			const separation = readSegmentDistance(a, b, axis.start, axis.end);
			const limit = axis.radiusM + required;
			return clearanceM === undefined ? separation > limit : separation >= limit;
		}
		return footprint ? !hitsPrism(a, b, bounds, footprint, required) : false;
	});
}

function detours(
	{ bounds: { min, max } }: SubsurfaceObstacle,
	margin: number,
	planeZ?: number
): Vec3[] {
	const offset = margin + defaults.clearanceEpsilonM;
	const xs = [min[0] - offset, max[0] + offset];
	const ys = [min[1] - offset, max[1] + offset];
	const zs = planeZ === undefined ? [min[2] - offset, max[2] + offset] : [planeZ];
	return xs.flatMap((x) => ys.flatMap((y) => zs.map((z): Vec3 => [x, y, z])));
}

function nextPoint(cost: readonly number[], visited: ReadonlySet<number>) {
	let best = -1;
	let lowest = Infinity;
	for (const [index, value] of cost.entries()) {
		if (!visited.has(index) && value < lowest) {
			best = index;
			lowest = value;
		}
	}
	return best;
}

function readPath(points: readonly Vec3[], parents: readonly number[], target: number) {
	const route: Vec3[] = [];
	for (let index = target; index >= 0; index = parents[index]) route.push(points[index]);
	return route.reverse();
}

function resolveRoute(points: readonly Vec3[], clear: (a: Vec3, b: Vec3) => boolean) {
	const target = /* Exact arithmetic: start at index zero and destination follows. */ 1;
	const undiscovered = /* Exact arithmetic: no predecessor is assigned. */ -1;
	const cost = points.map(() => Infinity);
	const parents = points.map(() => undiscovered);
	const visited = new Set<number>();
	cost[0] = 0;
	for (let from = nextPoint(cost, visited); from >= 0; from = nextPoint(cost, visited)) {
		if (from === target) return readPath(points, parents, from);
		visited.add(from);
		for (const [to, point] of points.entries()) {
			const score = cost[from] + distance(points[from], point);
			if (score >= cost[to] || !clear(points[from], point)) continue;
			cost[to] = score;
			parents[to] = from;
		}
	}
}

function validateRoute(start: Vec3, end: Vec3, margin: number, horizontal: boolean) {
	if (
		!isFiniteVector(start, 3) ||
		!isFiniteVector(end, 3) ||
		!Number.isFinite(margin) ||
		margin < 0
	)
		throw new RangeError('Invalid clearance route');
	if (horizontal && start[2] !== end[2])
		throw new RangeError('The route endpoints need a common elevation');
}

export function buildClearanceRoute(
	start: Vec3,
	end: Vec3,
	obstacles: readonly SubsurfaceObstacle[],
	options: Readonly<{
		margin: number;
		clearanceM?: number;
		accepts?: (point: Vec3) => boolean;
		horizontal?: boolean;
		acceptsSegment?: (a: Vec3, b: Vec3) => boolean;
	}>
): readonly Vec3[] | undefined {
	const { margin, clearanceM, accepts = () => true, horizontal = false } = options;
	validateRoute(start, end, margin, horizontal);
	if (!accepts(start) || !accepts(end) || distance(start, end) === 0) return;
	const clear = (a: Vec3, b: Vec3) =>
		readClearSegment(a, b, obstacles, margin, clearanceM) &&
		(options.acceptsSegment?.(a, b) ?? true);
	if (clear(start, end)) return [start, end];
	const points = [
		start,
		end,
		...obstacles.flatMap((obstacle) =>
			detours(
				obstacle,
				readObstacleMargin(obstacle, margin, clearanceM ?? 0),
				horizontal ? start[2] : undefined
			).filter(accepts)
		)
	];
	return resolveRoute(points, clear);
}
