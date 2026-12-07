import { bodyDefaults } from '../../../config/house';
import { bounds, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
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

function hasSolidOverlap(first: Solid, second: Solid) {
	const firstBounds = bounds(first.flat());
	const secondBounds = bounds(second.flat());
	return (
		firstBounds !== undefined &&
		secondBounds !== undefined &&
		hasBoundsOverlap(firstBounds, secondBounds) &&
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
