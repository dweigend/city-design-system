import { measurePolygon, type Vec2 } from '../../core/geometry';
import type { SoilColumn, TerrainSampler } from '../../domain/subsurface';
import { clipPlan, readPlanCorners, readTerrainPieces, type PlanBounds } from './section-plan';

type Height = (point: Vec2) => number;

function triangles(ring: readonly Vec2[]) {
	return ring
		.slice(/* Exact arithmetic: triangles start after the first two vertices. */ 2)
		.map((end, index) => [ring[0], ring[index + 1], end] as const);
}

function integratePositive(ring: readonly Vec2[], height: Height) {
	return triangles(clipPlan(ring, height)).reduce(
		(volume, triangle) =>
			volume +
			(measurePolygon(triangle).area * triangle.reduce((sum, p) => sum + height(p), 0)) /
				triangle.length,
		0
	);
}

export function readExcavatedStrata(
	terrain: TerrainSampler,
	column: SoilColumn,
	plan: PlanBounds,
	bottom: number,
	top: number,
	rings = [readPlanCorners(plan)]
) {
	const pieces = rings.flatMap((ring) => readTerrainPieces(terrain, plan, ring));
	const depth = (ring: readonly Vec2[], elevation: number, bound: number) =>
		integratePositive(
			ring,
			([x, y]) => elevation + terrain.sampleTerrainHeight(x, y) - column.groundZ - bound
		);
	return column.strata.flatMap(({ kind, topZ, bottomZ }) => {
		const volumeM3 = pieces.reduce(
			(sum, ring) =>
				sum +
				depth(ring, topZ, bottom) -
				depth(ring, topZ, top) -
				depth(ring, bottomZ, bottom) +
				depth(ring, bottomZ, top),
			0
		);
		return volumeM3 > 0 ? [{ stratum: kind, volumeM3 }] : [];
	});
}
