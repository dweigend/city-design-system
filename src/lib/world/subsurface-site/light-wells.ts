import { distance, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import {
	readFootprint,
	readFootprintTriangles,
	readPrismOverlap,
	validateSubsurfaceBounds,
	type BasementSpec,
	type SoilColumn,
	type SubsurfaceObstacle,
	type TerrainSampler
} from '../../domain/subsurface';
import { readPlanBounds, readPlanHeights } from './section-plan';
import { obstructsSky, readOpeningOverlap, type SkyObstruction } from './sky-opening';

export type OverheadWork = SubsurfaceObstacle | SkyObstruction;

export type LightWellSpec = Readonly<{
	address: string;
	basement: string;
	bounds: Bounds3;
	wallMarginM: number;
}>;

function readSharedOpening(
	ring: readonly Vec2[],
	bounds: Bounds3,
	margin: number
): readonly [Vec2, Vec2] | undefined {
	for (const [i, a] of ring.entries()) {
		const b = ring[(i + 1) % ring.length];
		const axis = a[0] === b[0] ? 1 : a[1] === b[1] ? 0 : undefined;
		if (axis === undefined) continue;
		const normal = axis === 0 ? 1 : 0;
		const side = a[axis] < b[axis] === (axis === 0) ? 'max' : 'min';
		if (a[normal] !== bounds[side][normal]) continue;
		const low = Math.max(bounds.min[axis], Math.min(a[axis], b[axis]) + margin);
		const high = Math.min(bounds.max[axis], Math.max(a[axis], b[axis]) - margin);
		if (high - low <= margin) continue;
		return axis === 0
			? [
					[low, a[1]],
					[high, a[1]]
				]
			: [
					[a[0], low],
					[a[0], high]
				];
	}
}

function validateSky(
	{ address, bounds, wallMarginM: margin }: LightWellSpec,
	basement: string,
	minimum: number,
	obstacles: readonly SubsurfaceObstacle[],
	overhead: readonly OverheadWork[]
) {
	const contact = /* Exact arithmetic: verify the occupied volume without extra clearance. */ 0;
	const blocked = obstacles.some(
		(work) => work.id !== basement && readPrismOverlap(bounds, work, contact)
	);
	const sky: Bounds3 = {
		min: [bounds.min[0] + margin, bounds.min[1] + margin, minimum],
		max: [bounds.max[0] - margin, bounds.max[1] - margin, Infinity]
	};
	validateSubsurfaceBounds({ min: sky.min, max: [sky.max[0], sky.max[1], bounds.max[2] + margin] });
	if (
		blocked ||
		overhead.some((work) =>
			'triangles' in work ? obstructsSky(sky, work) : readPrismOverlap(sky, work, contact)
		)
	)
		throw new RangeError(`Light well ${address} has an obstructed shaft or sky opening`);
}

export function buildLightWell(
	spec: LightWellSpec,
	basement: BasementSpec,
	terrain: TerrainSampler,
	column: SoilColumn,
	obstacles: readonly SubsurfaceObstacle[],
	overhead: readonly OverheadWork[]
) {
	const { address, bounds, wallMarginM: margin } = spec;
	validateSubsurfaceBounds(bounds);
	if (!Number.isFinite(margin) || margin <= 0)
		throw new RangeError('Invalid light-well wall margin');
	const heights = readPlanHeights(terrain, readPlanBounds(bounds));
	const minimum = Math.min(...heights);
	const maximum = Math.max(...heights);
	const surveyDepth = column.groundZ - (column.strata.at(-1)?.bottomZ ?? column.groundZ);
	const low = Math.max(bounds.min[2], basement.bounds.min[2]) + margin;
	const high = Math.min(minimum, basement.bounds.max[2]) - margin;
	const { ring } = readFootprint(basement.bounds, basement.footprint);
	const opening = readSharedOpening(ring, bounds, margin);
	if (
		!opening ||
		high <= low ||
		readFootprintTriangles(ring).some((triangle) => readOpeningOverlap(triangle, bounds))
	)
		throw new RangeError(`Light well ${address} needs a shared basement wall with a clear opening`);
	if (bounds.max[2] < maximum || bounds.min[2] < maximum - surveyDepth)
		throw new RangeError(`Light well ${address} must open to grade within the surveyed soil`);
	validateSky(spec, basement.address, minimum, obstacles, overhead);
	const [a, b] = opening;
	const daylightOpening: readonly Vec3[] = [
		[...a, low],
		[...b, low],
		[...b, high],
		[...a, high]
	];
	return { ...spec, daylightOpening, openingAreaM2: distance(a, b) * (high - low) };
}
