import {
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	length,
	scaled,
	sum,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { prismFaces } from './solid';

export type Polyhedron = readonly (readonly Vec3[])[];
export type Plane = Readonly<{ origin: Vec3; normal: Vec3 }>;

const { intersectionTolerance: tolerance } = spatialLatticeConfig;
const samePoint = (a: Vec3, b: Vec3) => length(displacement(a, b)) <= tolerance;

export function faceNormal(loop: readonly Vec3[]): Vec3 {
	const [origin] = loop;
	const normal = loop.reduce<Vec3>(
		([x, y, z], point, i) => {
			const [u, v, w] = crossProduct(
				displacement(origin, point),
				displacement(origin, loop[(i + 1) % loop.length])
			);
			return [x + u, y + v, z + w];
		},
		/* Exact arithmetic: vector sum identity. */ [0, 0, 0]
	);
	return normal;
}

export function boxPolyhedron([x, y, z]: Vec3, [u, v, w]: Vec3): Polyhedron {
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
		const radial = displacement(center, point);
		const x = dotProduct(radial, u);
		const y = dotProduct(radial, v);
		const half = y < 0 || (y === 0 && x > 0) ? 0 : 1;
		return { point, x, y, half };
	});
	// Compare half-planes and the signed turn within each half-plane.
	return basis.sort((a, b) => a.half - b.half || b.x * a.y - b.y * a.x).map(({ point }) => point);
}

function clipLoop(loop: readonly Vec3[], distance: (point: Vec3) => number) {
	const kept: Vec3[] = [];
	for (const [i, a] of loop.entries()) {
		const b = loop[(i + 1) % loop.length];
		const da = distance(a);
		const db = distance(b);
		if (da <= 0) kept.push(a);
		if ((da < 0 && db > 0) || (da > 0 && db < 0)) kept.push(interpolation(a, b, da / (da - db)));
	}
	return kept;
}

function hasArea(loop: readonly Vec3[]) {
	if (loop.length < 3) return false;
	const extent = Math.max(...loop.map((point) => length(displacement(loop[0], point))));
	return length(faceNormal(loop)) > tolerance * extent;
}

/** Intersects an outward-wound convex shell with the inner half-space of an outward plane. */
export function clipPolyhedron(faces: Polyhedron, { origin, normal }: Plane): Polyhedron {
	const values = new Map<Vec3, number>();
	let inside = false;
	let outside = false;
	for (const loop of faces)
		for (const point of loop) {
			if (values.has(point)) continue;
			const d = dotProduct(normal, displacement(origin, point));
			const value = Math.abs(d) <= tolerance ? 0 : d;
			values.set(point, value);
			if (value < 0) inside = true;
			if (value > 0) outside = true;
		}
	if (!outside) return faces;
	if (!inside) return [];
	const distance = (point: Vec3) => values.get(point) ?? 0;
	const cap: Vec3[] = [];
	const cut = faces.flatMap((loop) => {
		const kept = clipLoop(loop, distance);
		if (!hasArea(kept)) return [];
		// A face that shrinks to an edge cannot subdivide the new cap boundary.
		for (const point of kept)
			if (distance(point) === 0 && !cap.some((other) => samePoint(point, other))) cap.push(point);
		return [kept];
	});
	if (cap.length >= 3) cut.push(orderFace(cap, normal));
	return cut;
}

export function bisect(center: Vec3, peer: Vec3): Plane {
	return {
		origin: interpolation(center, peer, /* Exact arithmetic: midpoint fraction. */ 0.5),
		normal: unitVector(displacement(center, peer))
	};
}
