import { measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { BayRings } from './bay-addresses';
import type { LatticePoint } from './foundation';
import { fanTriangles } from './foundation-prism';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;

function isFlat(ring: readonly LatticePoint[]) {
	return ring.every(({ position }) => position[2] === ring[0].position[2]);
}

function turn(a: Vec2, b: Vec2, c: Vec2) {
	return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function touches(point: Vec2, a: Vec2, b: Vec2, c: Vec2, tolerance: number) {
	return (
		turn(a, b, point) >= -tolerance &&
		turn(b, c, point) >= -tolerance &&
		turn(c, a, point) >= -tolerance
	);
}

function readEars(points: readonly Vec2[], order: number[], tolerance: number) {
	const ears: number[][] = [];
	while (order.length > 3) {
		const at = order.findIndex((b, i) => {
			const a = order[(i + order.length - 1) % order.length];
			const c = order[(i + 1) % order.length];
			if (turn(points[a], points[b], points[c]) <= tolerance) return false;
			return order.every(
				(p) =>
					p === a ||
					p === b ||
					p === c ||
					!touches(points[p], points[a], points[b], points[c], tolerance)
			);
		});
		if (at < 0) throw new RangeError('Spatial bay ring cannot be triangulated');
		ears.push([
			order[(at + order.length - 1) % order.length],
			order[at],
			order[(at + 1) % order.length]
		]);
		order.splice(at, 1);
	}
	return [...ears, order];
}

/** Returns a boundary-preserving split only when a counterclockwise ring has a reflex turn. */
export function readConcaveTriangles(ring: readonly Vec2[]) {
	const concave = ring.some(
		(a, i) => turn(a, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) < 0
	);
	if (concave)
		return readEars(
			ring,
			ring.map((_, i) => i),
			/* Exact arithmetic: preserve all nonzero plan turns when choosing frame triangles. */ 0
		);
}

/** Selects convex plan parts once per column. A shared strip seam can insert a collinear
 * vertex, so retain every boundary edge when triangulating. Warped caps of strict convex
 * bays use the same geometric fan as the ordinary foundation. */
export function readPlanRings({ bottom, top }: BayRings, normalize: (p: Vec3) => Vec3) {
	const points = bottom.map(({ position }): Vec2 => {
		const [x, y] = normalize(position);
		return [x, y];
	});
	const order = points.map((_, i) => i);
	if (measurePolygon(points).area < 0) order.reverse();
	const strict = order.every(
		(a, i) =>
			turn(
				points[a],
				points[order[(i + 1) % order.length]],
				points[order[(i + 2) % order.length]]
			) > tolerance
	);
	if (!strict) return readEars(points, order, tolerance);
	if (isFlat(bottom) && isFlat(top)) return [order];
	return fanTriangles(order.map((i) => bottom[i])).map((triangle) =>
		triangle.map((point) => bottom.indexOf(point))
	);
}
