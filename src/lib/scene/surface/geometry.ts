import earcut from 'earcut';
import type { Box3 } from 'three';
import { defaults } from '../../../config/surface';
import { convexHull, type Vec2 } from '../../core/geometry';
import { readShapeArrays, type ShapeArrays } from '../../core/mesh';
import type { Shape } from '../../core/object';

/** Projects a shape with the same cap triangulation revision and order as Three r187. */
export function shapeArrays(shape: Shape): ShapeArrays {
	return readShapeArrays(shape, earcut);
}

function axisGap(minA: number, maxA: number, minB: number, maxB: number) {
	return Math.max(
		/* Exact arithmetic: overlapping intervals have zero gap. */ 0,
		minA - maxB,
		minB - maxA
	);
}

function axisBridge(
	minA: number,
	maxA: number,
	minB: number,
	maxB: number
): readonly [number, number] {
	if (maxA < minB) return [maxA, minB];
	if (maxB < minA) return [minA, maxB];
	const mid =
		(Math.max(minA, minB) + Math.min(maxA, maxB)) *
		/* Exact arithmetic: midpoint of an interval. */ 0.5;
	return [mid, mid];
}

function axisSlab(
	start: number,
	end: number,
	min: number,
	max: number,
	range: [number, number]
): boolean {
	const delta = end - start;
	if (delta === /* Exact arithmetic: parallel segment must lie inside the slab. */ 0)
		return start >= min && start <= max;
	const t0 = (min - start) / delta;
	const t1 = (max - start) / delta;
	range[0] = Math.max(range[0], Math.min(t0, t1));
	range[1] = Math.min(range[1], Math.max(t0, t1));
	return range[0] <= range[1];
}

function orderEndpoints(
	a: readonly [number, number, number],
	b: readonly [number, number, number]
): readonly [readonly [number, number, number], readonly [number, number, number]] {
	for (const axis of /* Exact arithmetic: X, Y and Z coordinate indices. */ [0, 1, 2] as const) {
		if (a[axis] !== b[axis]) return a[axis] < b[axis] ? [a, b] : [b, a];
	}
	return [a, b];
}

function segmentIntersectsBox(
	a: readonly [number, number, number],
	b: readonly [number, number, number],
	box: Box3
) {
	if (box.isEmpty()) return false;
	const [start, end] = orderEndpoints(a, b);
	const range: [number, number] = [
		/* Exact arithmetic: parametric segment start. */ 0,
		/* Exact arithmetic: parametric segment end. */ 1
	];
	return (
		axisSlab(start[0], end[0], box.min.x, box.max.x, range) &&
		axisSlab(start[1], end[1], box.min.y, box.max.y, range) &&
		axisSlab(start[2], end[2], box.min.z, box.max.z, range)
	);
}

/** Whether two nonempty surface bounds lie within the unobstructed neighbor adjacency gap in 3D. */
export function readSurfaceContact(a: Box3, b: Box3, others: readonly Box3[] = []) {
	if (a.isEmpty() || b.isEmpty()) return false;
	const dx = axisGap(a.min.x, a.max.x, b.min.x, b.max.x);
	const dy = axisGap(a.min.y, a.max.y, b.min.y, b.max.y);
	const dz = axisGap(a.min.z, a.max.z, b.min.z, b.max.z);
	const distance = Math.hypot(dx, dy, dz);
	if (distance > defaults.bodyContactToleranceM) return false;
	if (distance === /* Exact arithmetic: touching or overlapping bodies are never occluded. */ 0)
		return true;
	const [sx, ex] = axisBridge(a.min.x, a.max.x, b.min.x, b.max.x);
	const [sy, ey] = axisBridge(a.min.y, a.max.y, b.min.y, b.max.y);
	const [sz, ez] = axisBridge(a.min.z, a.max.z, b.min.z, b.max.z);
	const start = [sx, sy, sz] as const;
	const end = [ex, ey, ez] as const;
	return !others.some(
		(other) => other !== a && other !== b && segmentIntersectsBox(start, end, other)
	);
}

function strictlyInside(ring: readonly Vec2[], x: number, y: number) {
	for (let i = 0; i < ring.length; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % ring.length];
		if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0) return false;
	}
	return ring.length >= 3;
}

function recordExtremes(x: number, y: number, axes: number[], scores: number[], extremes: Vec2[]) {
	axes[0] = x;
	axes[1] = y;
	axes[2] = x + y;
	axes[3] = x - y;
	for (let a = 0; a < axes.length; a++) {
		const score = axes[a];
		if (score < scores[2 * a]) {
			scores[2 * a] = score;
			extremes[2 * a] = [x, y];
		}
		if (score > scores[2 * a + 1]) {
			scores[2 * a + 1] = score;
			extremes[2 * a + 1] = [x, y];
		}
	}
}

type VisitPoints = (visit: (x: number, y: number) => void) => void;

/** Reads the convex hull of a stable point traversal. The first pass finds eight extreme
 * points. The second keeps points on or outside their hull for the final sort (Akl–Toussaint). */
export function readConvexOutline(visitPoints: VisitPoints) {
	const extremes: Vec2[] = [];
	const axes = /* Exact arithmetic: x, y and the two diagonals. */ [0, 0, 0, 0];
	const scores = [
		Infinity,
		-Infinity,
		Infinity,
		-Infinity,
		Infinity,
		-Infinity,
		Infinity,
		-Infinity
	];
	let count = 0;
	visitPoints((x, y) => {
		count++;
		recordExtremes(x, y, axes, scores, extremes);
	});
	const core = convexHull(extremes);
	const boundary: Vec2[] = [];
	visitPoints((x, y) => {
		if (!strictlyInside(core, x, y)) boundary.push([x, y]);
	});
	return { count, outline: convexHull(boundary) };
}
