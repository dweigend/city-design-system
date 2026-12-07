import {
	crossProduct,
	distance,
	displacement,
	dotProduct,
	interpolation,
	length,
	measureOffsetDot,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Bounds3,
	type Vec3
} from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { prismFaces } from './solid';

export type Polyhedron = readonly (readonly Vec3[])[];
export type Plane = Readonly<{ origin: Vec3; normal: Vec3 }>;

const { intersectionTolerance: tolerance } = spatialLatticeConfig;
function samePoint(a: Vec3, b: Vec3) {
	return (
		Math.abs(a[0] - b[0]) <= tolerance &&
		Math.abs(a[1] - b[1]) <= tolerance &&
		Math.abs(a[2] - b[2]) <= tolerance &&
		distance(a, b) <= tolerance
	);
}

export function buildBoxPolyhedron([x, y, z]: Vec3, [u, v, w]: Vec3): Polyhedron {
	return prismFaces<Vec3>(
		[
			[x, y, z],
			[u, y, z],
			[u, v, z],
			[x, v, z]
		],
		[
			[x, y, w],
			[u, y, w],
			[u, v, w],
			[x, v, w]
		]
	);
}

export function tetrahedron([a, b, c, d]: readonly Vec3[]): Polyhedron {
	const faces = [
		[a, c, b],
		[a, b, d],
		[a, d, c],
		[b, c, d]
	];
	const orientation = dotProduct(
		crossProduct(displacement(a, b), displacement(a, c)),
		displacement(a, d)
	);
	return orientation > 0 ? faces : faces.map((loop) => loop.reverse());
}

export function orderFace(points: readonly Vec3[], normal: Vec3): Vec3[] {
	const center = scaled(
		points.reduce<Vec3>(sum, /* Exact arithmetic: vector sum identity. */ [0, 0, 0]),
		1 / points.length
	);
	const u = unitVector(displacement(center, points[0]));
	const v = crossProduct(normal, u);
	const basis = points.map((point) => {
		const x = measureOffsetDot(u, center, point);
		const y = measureOffsetDot(v, center, point);
		const half = y < 0 || (y === 0 && x > 0) ? 0 : 1;
		return { point, x, y, half };
	});
	// Compare half-planes and the signed turn within each half-plane.
	return basis.sort((a, b) => a.half - b.half || b.x * a.y - b.y * a.x).map(({ point }) => point);
}

function clipLoop(loop: readonly Vec3[], distance: (point: Vec3) => number, boundary: Vec3[]) {
	if (!loop.length) return loop;
	let kept: Vec3[] | undefined;
	const firstDistance = distance(loop[0]);
	let da = firstDistance;
	for (let i = 0; i < loop.length; i++) {
		const a = loop[i];
		const next = i + 1 < loop.length;
		const b = next ? loop[i + 1] : loop[0];
		const db = next ? distance(b) : firstDistance;
		const crosses = (da < 0 && db > 0) || (da > 0 && db < 0);
		if (!kept && (!(da <= 0) || crosses)) kept = loop.slice(0, i);
		if (da <= 0) kept?.push(a);
		if (da === 0) boundary.push(a);
		if (crosses) {
			const cut = interpolation(a, b, da / (da - db));
			kept?.push(cut);
			boundary.push(cut);
		}
		da = db;
	}
	return kept ?? loop;
}

function hasArea(loop: readonly Vec3[]) {
	if (loop.length < 3) return false;
	const vector = readLoopAreaVector(loop);
	const origin = loop[0];
	let bound = 0;
	for (const point of loop)
		bound = Math.max(
			bound,
			Math.abs(point[0] - origin[0]) +
				Math.abs(point[1] - origin[1]) +
				Math.abs(point[2] - origin[2])
		);
	// Twice the L1 bound also covers rounding. Resolve thin cuts with the same
	// Euclidean test as before, including inputs near the area threshold.
	const largest = Math.max(Math.abs(vector[0]), Math.abs(vector[1]), Math.abs(vector[2]));
	if (largest > tolerance * bound * 2) return true;
	const area = length(vector);
	if (area === 0) return false;
	let extent = 0;
	for (const point of loop) extent = Math.max(extent, distance(loop[0], point));
	return area > tolerance * extent;
}

type AreaCache = WeakMap<readonly Vec3[], boolean>;

function hasCachedArea(loop: readonly Vec3[], cache?: AreaCache) {
	const known = cache?.get(loop);
	if (known !== undefined) return known;
	const valid = hasArea(loop);
	cache?.set(loop, valid);
	return valid;
}

function readSide(loops: Iterable<Iterable<Vec3>>, { origin, normal }: Plane) {
	let inside = false;
	let outside = false;
	for (const loop of loops)
		for (const point of loop) {
			const d = measureOffsetDot(normal, origin, point);
			inside ||= d < -tolerance;
			outside ||= d > tolerance;
			if (inside && outside) return 'crossing';
		}
	return outside ? 'outside' : 'inside';
}

function addCapPoint(cap: Vec3[], point: Vec3) {
	for (const other of cap) if (samePoint(point, other)) return;
	cap.push(point);
}

function readBoundsSide({ min, max }: Bounds3, { origin, normal }: Plane) {
	const x = normal[0];
	const y = normal[1];
	const z = normal[2];
	const upper =
		x * ((x < 0 ? min[0] : max[0]) - origin[0]) +
		y * ((y < 0 ? min[1] : max[1]) - origin[1]) +
		z * ((z < 0 ? min[2] : max[2]) - origin[2]);
	if (upper <= tolerance) return 'inside';
	const lower =
		x * ((x < 0 ? max[0] : min[0]) - origin[0]) +
		y * ((y < 0 ? max[1] : min[1]) - origin[1]) +
		z * ((z < 0 ? max[2] : min[2]) - origin[2]);
	if (lower > tolerance) return 'outside';
}

/** Intersects an outward-wound convex shell with the inner half-space of an outward plane. */
export function clipPolyhedron(
	faces: Polyhedron,
	plane: Plane,
	extent?: Bounds3,
	vertices?: ReadonlySet<Vec3>,
	areaCache?: AreaCache
): Polyhedron {
	if (!faces.length) return faces;
	// Voronoi clips test many planes on the same shell and can reuse its distinct vertices.
	const loops = vertices ? [vertices] : faces;
	// An extent encloses the input and remains conservative after earlier cuts.
	const side = (extent && readBoundsSide(extent, plane)) ?? readSide(loops, plane);
	if (side === 'inside') return faces;
	if (side === 'outside') return [];
	const distance = (point: Vec3) => {
		const d = measureOffsetDot(plane.normal, plane.origin, point);
		return Math.abs(d) <= tolerance ? 0 : d;
	};
	const cap: Vec3[] = [];
	const boundary: Vec3[] = [];
	const cut: (readonly Vec3[])[] = [];
	for (const loop of faces) {
		boundary.length = /* Exact arithmetic: reuse the empty boundary buffer. */ 0;
		const kept = clipLoop(loop, distance, boundary);
		if (!hasCachedArea(kept, areaCache)) continue;
		// A face that shrinks to an edge cannot subdivide the new cap boundary.
		for (const point of boundary) addCapPoint(cap, point);
		cut.push(kept);
	}
	if (cap.length >= 3) cut.push(orderFace(cap, plane.normal));
	return cut;
}

export function bisect(center: Vec3, peer: Vec3): Plane {
	return {
		origin: interpolation(center, peer, /* Exact arithmetic: midpoint fraction. */ 0.5),
		normal: unitVector(displacement(center, peer))
	};
}

/** Rejects an excluded source shell before constructing its first cap. */
export function clipToBay(
	faces: Polyhedron,
	extent: Bounds3,
	planes: readonly Plane[],
	areaCache: AreaCache
): Polyhedron {
	const cuts: Plane[] = [];
	for (const plane of planes) {
		const side = readBoundsSide(extent, plane);
		if (side === 'outside') return [];
		if (side !== 'inside') cuts.push(plane);
	}
	let clipped = faces;
	for (const plane of cuts) {
		clipped = clipPolyhedron(clipped, plane, undefined, undefined, areaCache);
		if (!clipped.length) break;
	}
	return clipped;
}
