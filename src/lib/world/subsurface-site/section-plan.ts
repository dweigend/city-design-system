import { type Vec2 } from '../../core/geometry';
import type { createTerrainSampler } from '../../domain/subsurface';

function interpolatePlan(a: Vec2, b: Vec2, t: number): Vec2 {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export type PlanBounds = Readonly<{ min: Vec2; max: Vec2 }>;
type Sampler = ReturnType<typeof createTerrainSampler>;

export function readPlanCorners({ min: [x, y], max: [u, v] }: PlanBounds): readonly Vec2[] {
	return [
		[x, y],
		[u, y],
		[u, v],
		[x, v]
	];
}

export function clipPlan(ring: readonly Vec2[], signed: (point: Vec2) => number): Vec2[] {
	const result: Vec2[] = [];
	for (const [index, a] of ring.entries()) {
		const b = ring[(index + 1) % ring.length];
		const start = signed(a);
		const end = signed(b);
		if (start >= 0) result.push(a);
		if (start * end < 0) result.push(interpolatePlan(a, b, start / (start - end)));
	}
	return result;
}

export function readTerrainPieces(terrain: Sampler, box: PlanBounds, ring = readPlanCorners(box)) {
	return terrain.readTerrainBreaks(ring).reduce<readonly (readonly Vec2[])[]>(
		(pieces, split) =>
			pieces.flatMap((piece) => {
				const signs = piece.map(split);
				if (signs.every((n) => n >= 0) || signs.every((n) => n <= 0)) return [piece];
				return [clipPlan(piece, (point) => -split(point)), clipPlan(piece, split)];
			}),
		[ring]
	);
}

export function readPlanBounds(
	bounds: Readonly<{ min: readonly number[]; max: readonly number[] }>
): PlanBounds {
	return { min: [bounds.min[0], bounds.min[1]], max: [bounds.max[0], bounds.max[1]] };
}

export function readPlanHeights(
	terrain: Sampler,
	box: PlanBounds,
	pieces = [readPlanCorners(box)]
) {
	return pieces.flatMap((piece) =>
		readTerrainPieces(terrain, box, piece).flatMap((ring) =>
			ring.map(([x, y]) => terrain.sampleTerrainHeight(x, y))
		)
	);
}

export function readPlanCenter({ min, max }: PlanBounds): Vec2 {
	return interpolatePlan(min, max, /* Exact arithmetic: midpoint. */ 0.5);
}

export function validatePlanBounds({ min, max }: PlanBounds) {
	if (![...min, ...max].every(Number.isFinite) || min[0] >= max[0] || min[1] >= max[1])
		throw new RangeError('Expected positive finite plan bounds');
}
