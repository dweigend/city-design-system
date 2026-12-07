import { bodyDefaults } from '../../../config/house';
import {
	bounds,
	length,
	measureOffsetDot,
	readLoopAreaVector,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import { hasSpanOverlap, spanStock } from '../../domain/module-connection';
import {
	readBodyBounds,
	readBodyFootprint,
	type BodyRegistry,
	type PlacedBody
} from './body-state';
import type { BodyId } from './contract';

type Solid = readonly (readonly Vec3[])[];

function hasBoundsOverlap(first: Bounds3, second: Bounds3) {
	return first.min.every(
		(minimum, axis) =>
			Math.min(first.max[axis], second.max[axis]) - Math.max(minimum, second.min[axis]) >
			bodyDefaults.bodyCollisionToleranceM
	);
}

export function readBodySolids({ module }: PlacedBody): readonly Solid[] {
	return module.physical?.pieces ?? [];
}

function containsBall(faces: Solid, points: readonly Vec3[], center: Vec3) {
	const interior = readLoopCenter(points);
	return faces.every((face) => {
		const normal = readLoopAreaVector(face);
		const magnitude = length(normal);
		if (magnitude === 0) return false;
		const inward = Math.sign(measureOffsetDot(normal, face[0], interior));
		const distance = inward * measureOffsetDot(normal, face[0], center);
		return distance > spanStock.toleranceM * magnitude;
	});
}

function hasSolidOverlap(first: Solid, second: Solid) {
	const firstPoints = first.flat();
	const secondPoints = second.flat();
	const firstBounds = bounds(firstPoints);
	const secondBounds = bounds(secondPoints);
	if (!firstBounds || !secondBounds || !hasBoundsOverlap(firstBounds, secondBounds)) return false;
	const midpoint = /* Exact arithmetic: midpoint of the overlapping bounds. */ 0.5;
	const [east, north, elevation] = firstBounds.min.map(
		(minimum, axis) =>
			midpoint * Math.max(minimum, secondBounds.min[axis]) +
			midpoint * Math.min(firstBounds.max[axis], secondBounds.max[axis])
	);
	const center: Vec3 = [east, north, elevation];
	// A ball inside both solids overlaps by more than the tolerance on every axis.
	return (
		(containsBall(first, firstPoints, center) && containsBall(second, secondPoints, center)) ||
		hasSpanOverlap(first, second)
	);
}

export function intersectsBody(solid: Solid, body: PlacedBody) {
	return readBodySolids(body).some((piece) => hasSolidOverlap(solid, piece));
}

function readPlanInterval(plan: readonly Vec2[], [eastAxis, northAxis]: Vec2) {
	let min = Infinity;
	let max = -Infinity;
	for (const [east, north] of plan) {
		const point = east * eastAxis + north * northAxis;
		min = Math.min(min, point);
		max = Math.max(max, point);
	}
	return { min, max };
}

function overlapsAcrossEdges(plan: readonly Vec2[], other: readonly Vec2[]) {
	return plan.every(([east, north], index) => {
		const [nextEast, nextNorth] = plan[(index + 1) % plan.length];
		const axis: Vec2 = [north - nextNorth, nextEast - east];
		const first = readPlanInterval(plan, axis);
		const second = readPlanInterval(other, axis);
		const overlap = Math.min(first.max, second.max) - Math.max(first.min, second.min);
		return overlap > spanStock.toleranceM * Math.hypot(...axis);
	});
}

/** Checks through-mass overlap before posing or cutting. Upright prisms share the vertical
 * axis, so only their height intervals and plan edge normals can separate them. */
export function intersectsUnposedMass(first: PlacedBody, second: PlacedBody) {
	if (!hasBoundsOverlap(readBodyBounds(first), readBodyBounds(second))) return false;
	if (first.type === 'ribbon' || second.type === 'ribbon')
		return readBodySolids(first).some((piece) => intersectsBody(piece, second));
	const firstPlan = readBodyFootprint(first);
	const secondPlan = readBodyFootprint(second);
	return overlapsAcrossEdges(firstPlan, secondPlan) && overlapsAcrossEdges(secondPlan, firstPlan);
}

export function collidesWithBodies(candidate: PlacedBody, entries: BodyRegistry) {
	const extent = readBodyBounds(candidate);
	return [...entries].some(([id, { placed }]) => {
		if (!placed || isPermittedOverlap(candidate, id, placed)) return false;
		if (!hasBoundsOverlap(extent, readBodyBounds(placed))) return false;
		return readBodySolids(candidate).some((piece) => intersectsBody(piece, placed));
	});
}

function isPermittedOverlap(candidate: PlacedBody, id: BodyId, other: PlacedBody) {
	return (
		id === candidate.id || candidate.through.includes(id) || other.through.includes(candidate.id)
	);
}
