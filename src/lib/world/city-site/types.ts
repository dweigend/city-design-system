import type { Vec2 } from '../../core/geometry';
import type { Key } from '../../core/ref';
import type { Valley } from '../../domain/valley';
import type { CityRecipe, CityRecipeInput } from './recipe';
import type { CityTerrainSampler } from './sampling';

/** Keep the terrain revision getter in sync with mutable samplers, including after undo.
 * Omitting the getter declares that the sampler stays immutable for the life of the site. */
export type CitySiteOptions = Readonly<{
	terrainRevision?: () => string | Key;
	/** Conservative terrain and water elevation bound over a closed swept strip, in meters.
	 * A zero half-width requests the centerline only. Used by elevated infrastructure on alternate terrain. */
	readSurfaceUpperM?: (start: Vec2, end: Vec2, halfWidthM: number) => number;
	recipe?: CityRecipeInput;
}>;
export type CityFrame = Readonly<{
	origin: Vec2;
	frame: Readonly<{ bearing: number }>;
	sampleGround: CityTerrainSampler;
	terrainRevision?: CitySiteOptions['terrainRevision'];
	readSurfaceUpperM?: CitySiteOptions['readSurfaceUpperM'];
	recipe?: CityRecipe;
}>;

/** A city site with a default valley or an alternate ground source. */
export type CitySite = CityFrame & Readonly<{ valley: Valley | null }>;
