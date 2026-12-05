import {
	bounds,
	convexHull,
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	length,
	size,
	measurePointSegmentDistance,
	readLoopAreaVector,
	scaled,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { defaults } from '../../../config/variant-acceptance';
import type { AcceptanceSolid } from './types';

export function edges<Point>(ring: readonly Point[]) {
	return ring.map((point, index) => [point, ring[(index + 1) % ring.length]] as const);
}

export function plane(ring: readonly Vec3[]) {
	const origin = ring[0];
	const normal = unitVector(readLoopAreaVector(ring));
	const edge = ring.find((vertex) => length(displacement(origin, vertex)) > 0);
	if (!edge) throw new RangeError('Expected a nondegenerate face plane');
	const u = unitVector(displacement(origin, edge));
	const v = crossProduct(normal, u);
	return {
		normal,
		depth: (point: Vec3) => dotProduct(displacement(origin, point), normal),
		project: (point: Vec3): Vec2 => {
			const offset = displacement(origin, point);
			return [dotProduct(offset, u), dotProduct(offset, v)];
		}
	};
}

export function segmentGap(a: Vec2, b: Vec2, c: Vec2, d: Vec2) {
	if (isSegmentIntersection(a, b, c, d)) return 0;
	return Math.min(
		measurePointSegmentDistance(a, c, d),
		measurePointSegmentDistance(b, c, d),
		measurePointSegmentDistance(c, a, b),
		measurePointSegmentDistance(d, a, b)
	);
}

export function ringGap(a: readonly Vec2[], b: readonly Vec2[]) {
	const boundary = edges(b);
	return Math.min(
		...edges(a).flatMap(([start, end]) =>
			boundary.map(([from, to]) => segmentGap(start, end, from, to))
		)
	);
}

export function insideOrOn(point: Vec2, ring: readonly Vec2[], toleranceM: number) {
	return (
		isPointInsideSimpleRing(point, ring) ||
		edges(ring).some(([a, b]) => measurePointSegmentDistance(point, a, b) <= toleranceM)
	);
}

export function regionGap(a: readonly Vec2[], b: readonly Vec2[]) {
	if (!a.length || !b.length) return Infinity;
	if (
		(b.length >= 3 && a.some((p) => isPointInsideSimpleRing(p, b))) ||
		(a.length >= 3 && b.some((p) => isPointInsideSimpleRing(p, a)))
	)
		return 0;
	return ringGap(a, b);
}

function distinctDirections(directions: readonly Vec3[]) {
	const kept: Vec3[] = [];
	for (const axis of directions) {
		const magnitude = length(axis);
		if (magnitude <= defaults.parallelTolerance) continue;
		const direction = scaled(axis, 1 / magnitude);
		if (!kept.some((other) => length(crossProduct(direction, other)) <= defaults.parallelTolerance))
			kept.push(direction);
	}
	return kept;
}

export function prepareSolid({ body, facesM }: AcceptanceSolid) {
	const points = facesM.flat();
	const segments = facesM.flatMap(edges);
	const normals = distinctDirections(facesM.map((face) => plane(face).normal));
	const directions = distinctDirections(segments.map(([a, b]) => unitVector(displacement(a, b))));
	const box = bounds(points);
	if (!box || size(box).some((extent) => !(extent > 0)))
		throw new RangeError(`Expected solid geometry for ${body}`);
	return { body, facesM, points, segments, normals, directions, box };
}

type Solid = ReturnType<typeof prepareSolid>;
type Plane = ReturnType<typeof plane>;

export function section(solid: Solid, face: Plane) {
	const points = solid.segments.flatMap(([a, b]) => {
		const start = face.depth(a);
		const end = face.depth(b);
		const tolerance = defaults.geometryToleranceM;
		if (Math.abs(start) <= tolerance) return [face.project(a)];
		if (Math.abs(end) <= tolerance) return [face.project(b)];
		if (Math.sign(start) === Math.sign(end)) return [];
		return [face.project(interpolation(a, b, start / (start - end)))];
	});
	return points.length ? convexHull(points) : [];
}

function projection(points: readonly Vec3[], axis: Vec3) {
	const offsets = points.map((point) => dotProduct(point, axis));
	return { min: Math.min(...offsets), max: Math.max(...offsets) };
}

function intervalOverlap(a: { min: number; max: number }, b: { min: number; max: number }) {
	return Math.min(a.max, b.max) - Math.max(a.min, b.min);
}

/** Separating-axis measurement on two convex material pieces. Face and edge contacts are valid. */
export function clips(a: Solid, b: Solid) {
	const tolerance = defaults.geometryToleranceM;
	if (
		a.box.min.some(
			(min, axis) =>
				intervalOverlap(
					{ min, max: a.box.max[axis] },
					{ min: b.box.min[axis], max: b.box.max[axis] }
				) <= tolerance
		)
	)
		return false;
	const crossAxes = distinctDirections(
		a.directions.flatMap((first) => b.directions.map((second) => crossProduct(first, second)))
	);
	return [...a.normals, ...b.normals, ...crossAxes].every(
		(axis) => intervalOverlap(projection(a.points, axis), projection(b.points, axis)) > tolerance
	);
}

/** Whether collinear sections cover the full segment, within the plane tolerance. */
export function coversSegment(
	[from, to]: readonly [Vec2, Vec2],
	sections: readonly (readonly [Vec2, Vec2])[]
) {
	const epsilon = defaults.geometryToleranceM;
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const span = Math.hypot(dx, dy);
	if (span <= epsilon) return true;
	const lines = sections
		.flatMap(([a, b]) => {
			const onLine = ([x, y]: Vec2) =>
				Math.abs((x - from[0]) * dy - (y - from[1]) * dx) <= epsilon * span;
			if (!onLine(a) || !onLine(b)) return [];
			const project = ([x, y]: Vec2) => ((x - from[0]) * dx + (y - from[1]) * dy) / span;
			const first = project(a);
			const last = project(b);
			return [{ start: Math.min(first, last), end: Math.max(first, last) }];
		})
		.sort((a, b) => a.start - b.start);
	let covered = 0;
	for (const { start, end } of lines) {
		if (start > covered + epsilon) break;
		covered = Math.max(covered, end);
		if (covered >= span - epsilon) return true;
	}
	return false;
}

export function sameBoundary(a: readonly Vec2[], b: readonly Vec2[]) {
	const first = edges(a);
	const second = edges(b);
	return (
		first.every((edge) => coversSegment(edge, second)) &&
		second.every((edge) => coversSegment(edge, first))
	);
}
