import {
	bounds,
	crossProduct,
	displacement,
	distance,
	dotProduct,
	scaled,
	sum,
	unitVector,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { hull } from '../NEST2/ground';
import type { VolumePiece } from './nest-core';
import { boxSection, frameOf, type Plate } from './planar';

type Segment = readonly [Vec3, Vec3];
type Triangle = readonly [Vec3, Vec3, Vec3];

export const edges = <T>(ring: readonly T[]): [T, T][] =>
	ring.map((point, index) => [point, ring[(index + 1) % ring.length]]);

function pointSegment(p: Vec3, [a, b]: Segment) {
	const d = displacement(a, b);
	const lengthSquared = dotProduct(d, d);
	const t = lengthSquared ? dotProduct(displacement(a, p), d) / lengthSquared : 0;
	return distance(p, sum(a, scaled(d, Math.max(0, Math.min(1, t)))));
}

export function segmentGap([a, b]: Segment, [c, d]: Segment) {
	const u = displacement(a, b);
	const v = displacement(c, d);
	const w = displacement(c, a);
	const uu = dotProduct(u, u);
	const uv = dotProduct(u, v);
	const vv = dotProduct(v, v);
	const uw = dotProduct(u, w);
	const vw = dotProduct(v, w);
	const det = dotProduct(crossProduct(u, v), crossProduct(u, v));
	if (det > 0) {
		const s = (uv * vw - vv * uw) / det;
		const t = (uu * vw - uv * uw) / det;
		if (s >= 0 && s <= 1 && t >= 0 && t <= 1)
			return distance(sum(a, scaled(u, s)), sum(c, scaled(v, t)));
	}
	return Math.min(
		pointSegment(a, [c, d]),
		pointSegment(b, [c, d]),
		pointSegment(c, [a, b]),
		pointSegment(d, [a, b])
	);
}

export function ringGap(a: readonly Vec3[], b: readonly Vec3[]) {
	return Math.min(
		...edges(a).flatMap((first) => edges(b).map((second) => segmentGap(first, second)))
	);
}

function meshPoints(positions: readonly number[]) {
	const points: Vec3[] = [];
	for (let i = 0; i < positions.length; i += 3)
		points.push([positions[i], positions[i + 1], positions[i + 2]]);
	return points;
}

export function piecePoints(piece: VolumePiece): Vec3[] {
	if ('positions' in piece) return meshPoints(piece.positions);
	const [x0, x1, y0, y1, z0, z1] = piece;
	return [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z): Vec3 => [x, y, z])));
}

/** The mesh pieces here are convex floor, side or wedge solids. */
export function pieceSection(plate: Plate, piece: VolumePiece, offset: number): Vec2[] {
	if (!('positions' in piece)) return boxSection(plate, piece, offset);
	const { n, o, to2 } = frameOf(plate);
	const points = meshPoints(piece.positions);
	const depths = points.map((point) => dotProduct(displacement(o, point), n) - offset);
	const cuts: Vec2[] = [];
	for (let i = 0; i < piece.indices.length; i += 3) {
		for (const [a, b] of edges(piece.indices.slice(i, i + 3))) {
			const da = depths[a];
			const db = depths[b];
			if (da === 0) cuts.push(to2(points[a]));
			if (da * db < 0)
				cuts.push(to2(sum(points[a], scaled(displacement(points[a], points[b]), da / (da - db)))));
		}
	}
	return cuts.length >= 3 ? hull(cuts) : [];
}

function triangleData(points: Triangle) {
	const [a, b, c] = points;
	const normal = crossProduct(displacement(a, b), displacement(a, c));
	return {
		points,
		edges: edges(points),
		normal: dotProduct(normal, normal) ? unitVector(normal) : normal
	};
}

type Face = ReturnType<typeof triangleData>;

function insideFace(p: Vec3, face: Face) {
	return face.edges.every(
		([a, b]) => dotProduct(face.normal, crossProduct(displacement(a, b), displacement(a, p))) >= 0
	);
}

function pointFace(p: Vec3, face: Face) {
	const offset = dotProduct(face.normal, displacement(face.points[0], p));
	const projection = sum(p, scaled(face.normal, -offset));
	return insideFace(projection, face) ? Math.abs(offset) : Infinity;
}

function crossesFace([a, b]: Segment, face: Face) {
	const origin = face.points[0];
	const da = dotProduct(face.normal, displacement(origin, a));
	const db = dotProduct(face.normal, displacement(origin, b));
	return (
		da !== db &&
		da * db <= 0 &&
		insideFace(sum(a, scaled(displacement(a, b), da / (da - db))), face)
	);
}

/** The frame envelope is convex, so a fan covers its interior for junction checks. */
export function junctionGap(segment: Segment, ring: readonly Vec3[]) {
	return Math.min(
		...ring.slice(1, -1).map((vertex, i) => {
			const face = triangleData([ring[0], vertex, ring[i + 2]]);
			if (!dotProduct(face.normal, face.normal))
				return Math.min(...face.edges.map((edge) => segmentGap(segment, edge)));
			if (crossesFace(segment, face)) return 0;
			return Math.min(
				...segment.map((point) => pointFace(point, face)),
				...face.edges.map((edge) => segmentGap(segment, edge))
			);
		})
	);
}

function faceGap(a: Face, b: Face) {
	if (a.edges.some((edge) => crossesFace(edge, b)) || b.edges.some((edge) => crossesFace(edge, a)))
		return 0;
	return Math.min(
		...a.points.map((p) => pointFace(p, b)),
		...b.points.map((p) => pointFace(p, a)),
		...a.edges.flatMap((first) => b.edges.map((second) => segmentGap(first, second)))
	);
}

export function meshSurface(drawables: readonly Drawable[]) {
	return drawables.flatMap(({ shape, finish }) => {
		if (shape.kind !== 'mesh' || finish === 'line') return [];
		const points = meshPoints(shape.positions);
		const faces = [];
		for (let i = 0; i < shape.indices.length; i += 3) {
			const [a, b, c] = shape.indices.slice(i, i + 3).map((index) => points[index]);
			const face = triangleData([a, b, c]);
			if (dotProduct(face.normal, face.normal) > 0)
				faces.push({ face, bounds: bounds(face.points)! });
		}
		return faces;
	});
}

export function boundsGap(a: Bounds3, b: Bounds3) {
	return Math.hypot(
		...a.min.map((min, axis) => Math.max(0, min - b.max[axis], b.min[axis] - a.max[axis]))
	);
}

export function surfaceGap(
	a: ReturnType<typeof meshSurface>,
	b: ReturnType<typeof meshSurface>,
	limit: number
) {
	let gap = Infinity;
	for (const first of a) {
		for (const second of b) {
			if (boundsGap(first.bounds, second.bounds) > Math.min(gap, limit)) continue;
			gap = Math.min(gap, faceGap(first.face, second.face));
			if (gap === 0) return gap;
		}
	}
	return gap;
}
