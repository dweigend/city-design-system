/** Module: Projects house builds and addressed stock into the shared stage. */

import { move, type Part } from '../../core/object';
import { defaults } from '../../../config/house-projection';
import type { DisplayLevel } from '../focus';
import type { Drawable } from '../surface';
import { houseLevels } from './levels';
import type { HousePlacement } from './build';

export {
	/** Projects every visible build layer into shared-stage drawables in world XYZ meters. */
	projectHouseBuild,
	/** Detail, palette, addressing and rigid placement of a house build. */
	type HouseBuildProjectionOptions,
	/** Rotation in radians about world Z followed by translation in meters. */
	type HousePlacement
} from './build';

/** The drawing of a house at each display level of COLOR-6: which object detail it reads and how the slots look. `hidden` draws nothing. */
export { houseLevels } from './levels';
/** Model materials per style row and role, and one house's draw of them. */
export {
	/** The material assignment of every style row. */
	houseMaterials,
	/** Draws one material per role, deterministically keyed by house and seed. */
	planHouseMaterials,
	/** Material choices by role and material roles by house slot. */
	type HouseMaterials,
	/** Dominant body, contrasting body, accent, or roof tone in the house palette (MAT-10). */
	type MaterialRole
} from './materials';

/** The salience rule: which houses of a view are granted detail beyond the plain default. */
export {
	/** Assigns surface detail from focus and house features within block and viewport caps (MAT-15). */
	readHouseSalience,
	/** House and block IDs, orientation features, and interaction state used to rank drawing detail. */
	type SalienceCandidate
} from './salience';
/** Applies the semantic palette during use focus and supplies the legend's tokens. */
export {
	/** Applies the house function palette using the existing drawable geometry. */
	paintHouseUse,
	/** CSS color token by house use for use focus and its legend. */
	houseUseColors
} from './use-surfaces';
/** Cladding triangles of one block of houses at the near level. */
export const blockTriangleBudget = defaults.blockTriangleBudget;

const { sheetGapM } = defaults;

/** Gap in meters between houses laid side by side on one sheet. */
export const houseSheetGapM = sheetGapM;

/** Applies the hatch and translucency of a display level to an already surfaced stock part. */
export function styleHouseStock(drawable: Drawable, level: DisplayLevel): Drawable {
	const { hatch, fillAlpha } = houseLevels[level];
	return {
		...drawable,
		...(hatch ? { hatch } : {}),
		...(fillAlpha < 1 ? { fillAlpha, occlude: true } : {})
	};
}

/** Applies semantic part finishes to a previously projected addressed house. */
export { paintHouseFinishes } from './finishes';

/** Crease threshold for plain house masses in landscape views. */
export const houseBodyCreaseRad = defaults.plainCreaseRad;

/** Maximum fill triangles for the occupied urban study. */
export const urbanFrameTriangleBudget = defaults.urbanFrameTriangleBudget;

/** Maximum houses receiving detail in one urban study. */
export const urbanDetailedHouseCap = defaults.salientViewCap;

/** Projects a connected shell in the same frame and material as the stock mass. */
export function projectConnectedHouse(
	id: string,
	parts: readonly Part[],
	{ translation, radians }: HousePlacement
): Drawable[] {
	const zero = /* Exact arithmetic: these world-space parts have no fitting footprint. */ 0;
	return move(
		{ id, slots: ['mass'], parts, anchors: [], footprint: { width: zero, depth: zero } },
		translation,
		radians
	).parts.map(({ id, shape }) => ({ id, shape, ...houseLevels.full.surfaces.mass }));
}

/** Projects the hull and height of built house bodies as a single coarse extrusion. */
export { projectOccupiedHouseSilhouette } from './silhouette';

export {
	/** Projects parcel mass in the function palette, clipped to addressed storey bands. */
	projectHouseUseBands,
	/** Attaches an optional function view to the original drawing. */
	withHouseUseBands,
	/** Reads the alternate function view for an addressed projection. */
	readHouseUseDrawing
} from './use-bands';
