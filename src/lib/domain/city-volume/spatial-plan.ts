import { defaults as faceDefaults } from '../../../config/address-space';
import { isSimpleRingCounterclockwise, readOrientation2D, type Vec2 } from '../../core/geometry';
import type { BayRings } from './bay-addresses';
import type { LatticePoint } from './foundation';
import { fanTriangles } from './foundation-prism';

export type PlanTriangle = readonly [number, number, number];

/** Tests whether two finite XY segments cross strictly inside both spans. */
export function isProperSegmentCrossing(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
	return (
		readOrientation2D(a, b, c) * readOrientation2D(a, b, d) < 0 &&
		readOrientation2D(c, d, a) * readOrientation2D(c, d, b) < 0
	);
}

const planPoint = ({ position: [x, y] }: LatticePoint): Vec2 => [x, y];
const isFlat = (ring: readonly LatticePoint[]) =>
	ring.every(({ position }) => position[2] === ring[0].position[2]);

function triangleArea2([a, b, c]: PlanTriangle, points: readonly Vec2[]) {
	const [ax, ay] = points[a];
	const [bx, by] = points[b];
	const [cx, cy] = points[c];
	return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function readEars(points: readonly Vec2[], order: number[], minimumArea2?: number) {
	const ears: PlanTriangle[] = [];
	while (order.length > 3) {
		const at = order.findIndex((b, i) => {
			const a = order[(i + order.length - 1) % order.length];
			const c = order[(i + 1) % order.length];
			if (readOrientation2D(points[a], points[b], points[c]) <= 0) return false;
			if (minimumArea2 !== undefined) {
				if (triangleArea2([a, b, c], points) <= minimumArea2) return false;
				if (order.length === /* Exact arithmetic: one ear and one remaining triangle. */ 4) {
					const opposite = order[(i + 2) % order.length];
					if (triangleArea2([a, c, opposite], points) <= minimumArea2) return false;
				}
			}
			return order.every(
				(p) =>
					p === a ||
					p === b ||
					p === c ||
					readOrientation2D(points[a], points[b], points[p]) < 0 ||
					readOrientation2D(points[b], points[c], points[p]) < 0 ||
					readOrientation2D(points[c], points[a], points[p]) < 0
			);
		});
		if (at < 0) return;
		ears.push([
			order[(at + order.length - 1) % order.length],
			order[at],
			order[(at + 1) % order.length]
		]);
		order.splice(at, 1);
	}
	const [a, b, c] = order;
	ears.push([a, b, c]);
	return ears;
}

function triangulate(points: readonly Vec2[], order: readonly number[]) {
	const triangles = readEars(points, [...order]);
	if (!triangles) throw new RangeError('Spatial bay ring cannot be triangulated');
	const tolerance = faceDefaults.faceTurnToleranceM2;
	if (triangles.every((part) => triangleArea2(part, points) > tolerance)) return triangles;

	// An almost straight shared seam can introduce a valid but unusably small ear.
	// Keep every corner and try a different internal diagonal before publishing caps.
	for (const offset of order.keys()) {
		const alternative = readEars(
			points,
			[...order.slice(offset), ...order.slice(0, offset)],
			tolerance
		);
		if (alternative) return alternative;
	}
	return triangles;
}

function readTurns(ring: readonly Vec2[]) {
	return ring.map((a, i) =>
		readOrientation2D(a, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length])
	);
}

/** Returns the interior, boundary-preserving split of a counterclockwise concave plan. */
export function readConcaveTriangles(ring: readonly Vec2[]) {
	if (readTurns(ring).some((turn) => turn < 0))
		return triangulate(
			ring,
			ring.map((_, i) => i)
		);
}

export function trianglePoints<T>(ring: readonly T[], triangles: readonly PlanTriangle[]) {
	return triangles.map(([a, b, c]) => [ring[a], ring[b], ring[c]] as const);
}

/** Triangulates a CCW bay cap in the same plan split used for the solids. */
export function bayCapTriangles<T extends LatticePoint>(ring: readonly T[]) {
	const triangles = readConcaveTriangles(ring.map(planPoint));
	return triangles ? trianglePoints(ring, triangles) : fanTriangles(ring);
}

/** Spatial clipping works on convex parts. A shared strip seam can insert a collinear
 * vertex, so retain every boundary edge when triangulating. Warped convex caps use
 * the ordinary foundation fan. Decide topology in world XY before normalizing for clipping. */
export function readPlanRings({ bottom, top }: BayRings) {
	const points = bottom.map(planPoint);
	const order = points.map((_, i) => i);
	if (!isSimpleRingCounterclockwise(points)) order.reverse();
	if (readTurns(order.map((i) => points[i])).some((turn) => turn <= 0))
		return triangulate(points, order);
	if (isFlat(bottom) && isFlat(top)) return [order];
	return fanTriangles(order.map((i) => bottom[i])).map((triangle) =>
		triangle.map((point) => bottom.indexOf(point))
	);
}
