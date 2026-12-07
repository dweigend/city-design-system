import { bodyDefaults } from '../../../config/house';
import { bounds, type Bounds3, type Vec3 } from '../../core/geometry';
import { hasSpanOverlap } from '../../domain/module-connection';
import { readBodyBounds, type BodyRegistry, type PlacedBody } from './body-state';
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
