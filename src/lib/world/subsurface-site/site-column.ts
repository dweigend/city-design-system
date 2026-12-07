import type { Vec2 } from '../../core/geometry';
import { createTerrainSampler, type SoilColumn, type TerrainSpec } from '../../domain/subsurface';

export function shiftColumn(reference: SoilColumn, groundZ: number): SoilColumn {
	const atGround = (elevation: number) => groundZ + (elevation - reference.groundZ);
	return {
		...reference,
		groundZ,
		strata: reference.strata.map((layer) => ({
			...layer,
			topZ: atGround(layer.topZ),
			bottomZ: atGround(layer.bottomZ)
		}))
	};
}

export function readCulturalRange(column: SoilColumn, heights: readonly number[]): SoilColumn {
	return {
		...column,
		strata: column.strata.map((layer) => ({
			...layer,
			topZ: layer.topZ + Math.min(...heights) - column.groundZ,
			bottomZ: layer.bottomZ + Math.max(...heights) - column.groundZ
		}))
	};
}

export function readSiteColumn(
	site: Readonly<{ column: SoilColumn; terrain: TerrainSpec }>,
	[x, y]: Vec2
) {
	const height = createTerrainSampler(site.terrain).sampleTerrainHeight(x, y);
	return shiftColumn(site.column, height);
}
