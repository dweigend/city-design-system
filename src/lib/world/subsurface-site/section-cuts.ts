import {
	bounds,
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	length,
	readLoopAreaVector,
	sum,
	scaled,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';
import {
	readFootprint,
	readFootprintTriangles,
	type SubsurfaceObstacle
} from '../../domain/subsurface';
import { readUtilityCutRings } from '../../domain/subsurface';

type Face = readonly Vec3[];
type Plane = (point: Vec3) => number;
type Solid = readonly Face[];
type Cutter = Readonly<{
	planes: readonly Plane[];
	extent: NonNullable<ReturnType<typeof bounds>>;
}>;

function readPrismFaces(bottom: Face, top: Face): Solid {
	return [
		bottom.toReversed(),
		top,
		...bottom.map((point, index) => {
			const next = (index + 1) % bottom.length;
			return [point, bottom[next], top[next], top[index]];
		})
	];
}

function readCutter(faces: Solid, stations: readonly Vec3[] = []): Cutter {
	const extent = bounds(faces.flat());
	if (!extent) throw new RangeError('Section cutter has no faces');
	const planes = faces.map((face) => {
		const normal = unitVector(readLoopAreaVector(face));
		const signed = (point: Vec3) => dotProduct(normal, displacement(face[0], point));
		// Adjacent station planes can be skewed. Enclose both rings when a side is twisted.
		const offset = Math.max(0, ...stations.map(signed));
		return (point: Vec3) => signed(point) - offset;
	});
	return { planes, extent };
}

export function readSectionCutters(works: readonly SubsurfaceObstacle[]) {
	return works.flatMap((work) => {
		if (work.axis) {
			const [start, end] = work.cutRings ?? readUtilityCutRings(work.axis);
			return [readCutter(readPrismFaces(start, end), [...start, ...end])];
		}
		const { ring } = readFootprint(work.bounds, work.footprint);
		return readFootprintTriangles(ring).map((triangle) =>
			readCutter(
				readPrismFaces(
					triangle.map(([x, y]) => [x, y, work.bounds.min[2]]),
					triangle.map(([x, y]) => [x, y, work.bounds.max[2]])
				)
			)
		);
	});
}

function readFaceClips(face: Face, plane: Plane, epsilon: number, cap: Map<string, Vec3>) {
	const inside: Vec3[] = [];
	const outside: Vec3[] = [];
	for (const [i, a] of face.entries()) {
		const b = face[(i + 1) % face.length];
		const start = plane(a);
		const end = plane(b);
		if (start <= epsilon) inside.push(a);
		if (start >= -epsilon) outside.push(a);
		if (Math.abs(start) <= epsilon) cap.set(a.join(','), a);
		if (Math.abs(start) <= epsilon || Math.abs(end) <= epsilon || start * end >= 0) continue;
		// Interpolate every shared edge in the same direction.
		const cut =
			start < 0
				? interpolation(a, b, start / (start - end))
				: interpolation(b, a, end / (end - start));
		cap.set(cut.join(','), cut);
		inside.push(cut);
		outside.push(cut);
	}
	return { inside, outside };
}

function readCap(points: readonly Vec3[], outside: Vec3) {
	const origin = scaled(
		points.reduce((total, point) => sum(total, point)),
		1 / points.length
	);
	const u = unitVector(displacement(origin, points[0]));
	const radial = points.map((point) => displacement(origin, point));
	const normal = radial.map((v) => crossProduct(u, v)).sort((a, b) => length(b) - length(a))[0];
	const outward =
		dotProduct(normal, displacement(origin, outside)) < 0
			? scaled(normal, /* Exact arithmetic: reverse the cap normal. */ -1)
			: normal;
	const v = unitVector(crossProduct(outward, u));
	const angle = (p: Vec3) => Math.atan2(dotProduct(v, p), dotProduct(u, p));
	return points
		.map((point, index) => ({ point, angle: angle(radial[index]) }))
		.sort((a, b) => a.angle - b.angle)
		.map(({ point }) => point);
}

function splitSolid(solid: Solid, plane: Plane) {
	const points = solid.flat();
	const distances = points.map(plane);
	const epsilon = Number.EPSILON * Math.max(1, ...points.flatMap((p) => p.map(Math.abs)));
	const outsidePoint = points.find((_, i) => distances[i] > epsilon);
	if (!outsidePoint) return { inside: solid };
	if (distances.every((d) => d >= -epsilon)) return { outside: solid };
	const cap = new Map<string, Vec3>();
	const inside: Face[] = [];
	const outside: Face[] = [];
	for (const face of solid) {
		const clips = readFaceClips(face, plane, epsilon, cap);
		if (clips.inside.length >= 3) inside.push(clips.inside);
		if (clips.outside.length >= 3) outside.push(clips.outside);
	}
	const closure = readCap([...cap.values()], outsidePoint);
	return { inside: [...inside, closure], outside: [...outside, closure.toReversed()] };
}

function subtract(solid: Solid, cutter: Cutter) {
	const extent = bounds(solid.flat());
	if (
		!extent ||
		extent.min.some(
			(low, axis) => low >= cutter.extent.max[axis] || extent.max[axis] <= cutter.extent.min[axis]
		)
	)
		return [solid];
	let inside = solid;
	const pieces: Solid[] = [];
	for (const plane of cutter.planes) {
		const split = splitSolid(inside, plane);
		if (!split.inside) return [solid];
		if (split.outside) pieces.push(split.outside);
		inside = split.inside;
	}
	return pieces;
}

function readMesh(faces: Solid): MeshShape {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const face of faces) {
		// Exact arithmetic: XYZ triples and a triangle fan.
		const offset = positions.length / 3;
		positions.push(...face.flat());
		for (let i = 1; i < face.length - 1; i++) {
			const a = displacement(face[0], face[i]);
			const b = displacement(face[0], face[i + 1]);
			if (length(crossProduct(a, b)) > 0) indices.push(offset, offset + i, offset + i + 1);
		}
	}
	return { kind: 'mesh', positions, indices };
}

export function subtractSectionWorks(shape: MeshShape, cutters: readonly Cutter[]) {
	if (!cutters.length) return [shape];
	const { positions } = shape;
	const points: Vec3[] = [];
	// Exact arithmetic: three components per point, two rings of equal size in the soil prism.
	for (let i = 0; i < positions.length; i += 3)
		points.push([positions[i], positions[i + 1], positions[i + 2]]);
	const middle = points.length / 2;
	const original = readPrismFaces(points.slice(0, middle), points.slice(middle));
	const pieces = cutters.reduce<readonly Solid[]>(
		(parts, cut) => parts.flatMap((part) => subtract(part, cut)),
		[original]
	);
	return pieces.map((piece) => (piece === original ? shape : readMesh(piece)));
}

export function isSectionBox(work: SubsurfaceObstacle) {
	if (work.axis) return false;
	if (!work.footprint) return true;
	const { min, max } = work.bounds;
	const area = (max[0] - min[0]) * (max[1] - min[1]);
	return readFootprint(work.bounds, work.footprint).area === area;
}
