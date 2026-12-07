import { Random } from '../../core/random';
import { buildSoilColumn, createTerrainSampler, type TerrainSpec } from './index';

export const exampleTerrain = {
	mode: 'terrace',
	origin: [0, 0],
	datumZ: 4,
	grade: [0.2, 0]
} as const satisfies TerrainSpec;

/** Samples a surveyed site on a terraced slope. */
export function buildSubsurfaceExample() {
	const terrain = createTerrainSampler(exampleTerrain);
	return buildSoilColumn('yard', terrain.sampleTerrainHeight(4, 0), Random.create({ seed: 35 }));
}
