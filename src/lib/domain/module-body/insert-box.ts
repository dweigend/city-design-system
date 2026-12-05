import { defaults } from '../../../config/module-body';
import { bounds, measurePolygon, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import type { BodyPatch } from './body';

export type Axis = 0 | 1 | 2;
export type Side = -1 | 1;
export const axes = /* Exact arithmetic: XYZ indices. */ [0, 1, 2] as const;
export const sides = /* Exact arithmetic: the two orientations of a box plane. */ [-1, 1] as const;
export const epsilon = defaults.bodyPlacementToleranceM;

const [xAxis, yAxis, zAxis] = axes;
export const xyz = (read: (axis: Axis) => number): Vec3 => [read(xAxis), read(yAxis), read(zAxis)];

export function planeAxes(axis: Axis, side: Side): readonly [Axis, Axis] {
	const index = axes.indexOf(axis);
	const next = axes[(index + 1) % axes.length];
	const last = axes[(index + axes.length - 1) % axes.length];
	return side > 0 ? [next, last] : [last, next];
}

export const planeAt = (box: Bounds3, axis: Axis, side: Side) =>
	(side > 0 ? box.max : box.min)[axis];

export const intersects = (a: Bounds3, b: Bounds3) =>
	axes.every((i) => Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]) > epsilon);

export const contains = (box: Bounds3, point: Vec3) =>
	axes.every((axis) => box.min[axis] < point[axis] && point[axis] < box.max[axis]);

export function subtract(box: Bounds3, cut: Bounds3): Bounds3[] {
	if (!intersects(box, cut)) return [box];
	const pieces: Bounds3[] = [];
	let core = box;
	for (const axis of axes) {
		const low = Math.max(core.min[axis], cut.min[axis]);
		const high = Math.min(core.max[axis], cut.max[axis]);
		const withLow = xyz((i) => (i === axis ? low : core.min[i]));
		const withHigh = xyz((i) => (i === axis ? high : core.max[i]));
		if (low - core.min[axis] > epsilon)
			pieces.push({ min: core.min, max: xyz((i) => (i === axis ? low : core.max[i])) });
		if (core.max[axis] - high > epsilon)
			pieces.push({ min: xyz((i) => (i === axis ? high : core.min[i])), max: core.max });
		core = { min: withLow, max: withHigh };
	}
	return pieces;
}

export type BoxFace = Readonly<{
	axis: Axis;
	side: Side;
	patch: BodyPatch;
	ring: readonly Vec3[];
	bounds: Bounds3;
}>;

/** Resolves a rectangular union, including box sides formed by several cell patches. */
export function readBox(
	patches: readonly BodyPatch[],
	point: (point: Vec3) => Vec3,
	direction: (normal: Vec3) => Vec3
) {
	const rings = patches.map(({ inset }) => inset.map(point));
	const box = bounds(rings.flat());
	if (!box || axes.some((i) => box.max[i] - box.min[i] <= epsilon))
		throw new RangeError('Insertion needs a nondegenerate box');
	const faces = patches.map((patch, index): BoxFace => {
		const normal = direction(patch.normal);
		const axis = axes.find((i) => Math.abs(normal[i]) >= 1 - epsilon);
		const ring = rings[index];
		if (axis === undefined) throw new RangeError('Insertion needs box-aligned faces');
		const side = normal[axis] > 0 ? 1 : -1;
		if (ring.some((vertex) => Math.abs(vertex[axis] - planeAt(box, axis, side)) > epsilon))
			throw new RangeError('Insertion needs a rectangular box envelope');
		const [u, v] = planeAxes(axis, side);
		const rectangle = bounds(ring);
		if (
			!rectangle ||
			Math.abs(
				measurePolygon(ring.map((vertex): Vec2 => [vertex[u], vertex[v]])).area -
					(rectangle.max[u] - rectangle.min[u]) * (rectangle.max[v] - rectangle.min[v])
			) > epsilon
		)
			throw new RangeError('Insertion needs rectangular box patches');
		return { axis, side, patch, ring, bounds: rectangle };
	});
	for (const axis of axes) {
		for (const side of sides) {
			const [u, v] = planeAxes(axis, side);
			const area = faces
				.filter((face) => face.axis === axis && face.side === side)
				.reduce((total, { bounds: b }) => total + (b.max[u] - b.min[u]) * (b.max[v] - b.min[v]), 0);
			if (Math.abs(area - (box.max[u] - box.min[u]) * (box.max[v] - box.min[v])) > epsilon)
				throw new RangeError('Insertion needs a closed box envelope');
		}
	}
	return { box, faces };
}

export function boxRings(box: Bounds3): readonly (readonly Vec3[])[] {
	return axes.flatMap((axis) =>
		sides.map((side) => {
			const [u, v] = planeAxes(axis, side);
			const corner = (x: Vec3, y: Vec3) =>
				xyz((i) => (i === axis ? planeAt(box, axis, side) : i === u ? x[u] : y[v]));
			return [
				corner(box.min, box.min),
				corner(box.max, box.min),
				corner(box.max, box.max),
				corner(box.min, box.max)
			];
		})
	);
}
