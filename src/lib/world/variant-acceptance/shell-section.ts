import { EndType, inflatePaths, JoinType, type Paths64 } from 'clipper2-ts';
import { defaults } from '../../../config/variant-acceptance';
import {
	convexHull,
	interpolation,
	isPointInsideSimpleRing,
	type Vec2,
	type Vec3
} from '../../core/geometry';

type Solid = Readonly<{ body: string; segments: readonly (readonly [Vec3, Vec3])[] }>;

const none = /* Exact arithmetic: zero area and the sum origin. */ 0;
const corners = /* Exact arithmetic: three corners make a polygon. */ 3;
const unit = /* Exact arithmetic: one tolerance step on the integer grid. */ 1;

function twiceArea(ring: readonly Vec2[]) {
	return ring.reduce((total, [x, y], i) => {
		const [u, v] = ring[(i + 1) % ring.length];
		return total + x * v - u * y;
	}, none);
}

/** The convex cut of a convex solid at height z, counterclockwise. */
function section({ segments }: Solid, z: number): Vec2[] {
	const hull = convexHull(
		segments.flatMap(([a, b]): Vec2[] => {
			if (a[2] < z === b[2] < z) return [];
			const [x, y] = interpolation(a, b, (z - a[2]) / (b[2] - a[2]));
			return [[x, y]];
		})
	);
	return twiceArea(hull) < none ? hull.toReversed() : [...hull];
}

/** The holes of the united cut through all solids of a body at height z: the plan regions the
 * material wraps completely. A slit wider than twice the tolerance leaves no hole. */
export function readSectionHoles(solids: readonly Solid[], body: string, z: number): Vec2[][] {
	const q = defaults.geometryToleranceM;
	const paths: Paths64 = solids
		.filter((solid) => solid.body === body)
		.map((solid) => section(solid, z))
		.filter((ring) => ring.length >= corners)
		.map((ring) => ring.map(([x, y]) => ({ x: Math.round(x / q), y: Math.round(y / q) })));
	// Each cut grows by the tolerance, so pieces that touch merge despite rounding.
	const rings = inflatePaths(paths, unit, JoinType.Miter, EndType.Polygon).map((path) =>
		path.map(({ x, y }): Vec2 => [x * q, y * q])
	);
	const outer = Math.sign(
		rings.reduce((best, ring) => {
			const area = twiceArea(ring);
			return Math.abs(area) > Math.abs(best) ? area : best;
		}, none)
	);
	return rings.filter((ring) => Math.sign(twiceArea(ring)) === -outer);
}

/** Whether a point lies in one of the holes. */
export function insideHole(point: Vec2, holes: readonly (readonly Vec2[])[]) {
	return holes.some((hole) => isPointInsideSimpleRing(point, hole));
}
