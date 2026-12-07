import {
	bounds,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	dotProduct,
	measureOffsetDot,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import {
	buildBoxPolyhedron,
	clipPolyhedron,
	type Plane,
	type Polyhedron
} from '../../domain/city-volume';
import { readLoopCenter } from '../../domain/address-space';
import { hasSpanOverlap, spanStock } from '../../domain/module-connection';

const { toleranceM } = spanStock;

export function boundSolid(faces: Polyhedron) {
	const points = faces.flat();
	return { faces, points, box: bounds(points) };
}

type Solid = ReturnType<typeof boundSolid>;

function planesOf({ faces }: Solid): Plane[] {
	return faces.map((face) => ({ origin: face[0], normal: unitVector(readLoopAreaVector(face)) }));
}

function convex({ points }: Solid, planes: readonly Plane[]) {
	return planes.every(({ origin, normal }) =>
		points.every((point) => measureOffsetDot(normal, origin, point) <= toleranceM)
	);
}

function faceProjection(face: readonly Vec3[], { normal }: Plane) {
	const axes = /* Exact arithmetic: the three world coordinate indices. */ [0, 1, 2] as const;
	const [drop] = axes.toSorted((a, b) => Math.abs(normal[b]) - Math.abs(normal[a]));
	const [u, v] = axes.filter((axis) => axis !== drop);
	const project = (point: Vec3): Vec2 => [point[u], point[v]];
	return { project, ring: face.map(project) };
}

function crossesFace(face: readonly Vec3[], plane: Plane, sample: Vec3, ray: Vec3) {
	const slope = dotProduct(plane.normal, ray);
	if (!slope) return false;
	const distance = measureOffsetDot(plane.normal, sample, plane.origin) / slope;
	if (distance <= 0) return false;
	const { project, ring } = faceProjection(face, plane);
	const hit = project(sum(sample, scaled(ray, distance)));
	if (ring.some((point, i) => isSegmentIntersection(point, ring[(i + 1) % ring.length], hit, hit)))
		return undefined;
	return isPointInsideSimpleRing(hit, ring);
}

/** Counts crossings of a closed boundary. A ray through an edge is ambiguous. For each
 * edge at most two directions of [1,t,t²] hit it, so there is always a retry which avoids edges. */
function contains({ faces, points }: Solid, planes: readonly Plane[], sample: Vec3) {
	const tries = points.length + points.length + 1;
	const leading = /* Exact arithmetic: first coordinate of the classification ray. */ 1;
	for (let attempt = 1; attempt <= tries; attempt++) {
		const t = 1 / attempt;
		const hits = faces.map((face, index) =>
			crossesFace(face, planes[index], sample, [leading, t, t * t])
		);
		if (!hits.includes(undefined))
			return hits.filter(Boolean).length % /* Exact arithmetic: odd crossing parity. */ 2 === 1;
	}
	throw new RangeError('Cannot classify final solid material away from its edges');
}

function sharedRegion({ box: first }: Solid, { box: second }: Solid) {
	if (!first || !second) return;
	const [x, y, z] = first.min.map((min, axis) => Math.max(min, second.min[axis]));
	const [u, v, w] = first.max.map((max, axis) => Math.min(max, second.max[axis]));
	if (u - x > toleranceM && v - y > toleranceM && w - z > toleranceM)
		return buildBoxPolyhedron([x, y, z], [u, v, w]);
}

function hasOccupiedCell(
	region: Polyhedron,
	planes: readonly Plane[],
	containsBoth: (point: Vec3) => boolean
) {
	const pending = [{ region, index: /* Exact arithmetic: first plane index. */ 0 }];
	while (pending.length) {
		const cell = pending.pop();
		if (!cell?.region.length) continue;
		const plane = planes[cell.index];
		if (!plane) {
			if (
				hasSpanOverlap(cell.region, cell.region) &&
				containsBoth(readLoopCenter(cell.region.flat()))
			)
				return true;
			continue;
		}
		const { origin, normal } = plane;
		const distances = cell.region.flat().map((point) => measureOffsetDot(normal, origin, point));
		const index = cell.index + 1;
		if (Math.min(...distances) < -toleranceM && Math.max(...distances) > toleranceM) {
			pending.push(
				{ region: clipPolyhedron(cell.region, plane), index },
				{
					region: clipPolyhedron(cell.region, {
						origin,
						normal: scaled(normal, /* Exact arithmetic: reverse the plane normal. */ -1)
					}),
					index
				}
			);
		} else pending.push({ region: cell.region, index });
	}
	return false;
}

/** Tests positive overlap of final material, including nonconvex bodies and addressed cells.
 * After broad phase, convex shells use SAT. For a concavity, partition only the shared region:
 * no boundary crosses the interior of a partition cell, so one interior sample classifies it. */
export function solidsOverlap(a: Solid, b: Solid) {
	let shared = sharedRegion(a, b);
	if (!shared || !hasSpanOverlap(a.faces, b.faces)) return false;
	const aPlanes = planesOf(a);
	const bPlanes = planesOf(b);
	const aConvex = convex(a, aPlanes);
	const bConvex = convex(b, bPlanes);
	if (aConvex && bConvex) return true;
	const partitions = [];
	for (const { convex, planes } of [
		{ convex: aConvex, planes: aPlanes },
		{ convex: bConvex, planes: bPlanes }
	]) {
		if (convex) for (const plane of planes) shared = clipPolyhedron(shared, plane);
		else partitions.push(...planes);
	}
	return hasOccupiedCell(
		shared,
		partitions,
		(point) => (aConvex || contains(a, aPlanes, point)) && (bConvex || contains(b, bPlanes, point))
	);
}

export function readSolidOverlap(a: Polyhedron, b: Polyhedron) {
	return solidsOverlap(boundSolid(a), boundSolid(b));
}
