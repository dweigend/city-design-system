import type { PlaceableObject } from '../../core/object';
import type { DisplayLevel } from '../focus';
import { houseLevels, styleHouseStock } from '../house-projection';
import { resolveSurfaces, type Drawable, type SurfaceAssignment } from '../surface';

/** Object detail needed by the legacy sheets' selected viewing level. */
export function readHouseDetail(level: DisplayLevel) {
	return houseLevels[level].detail;
}

/** Colors existing addressed sheet parts using their legacy slots. */
export function projectHouse(object: PlaceableObject, level: DisplayLevel): Drawable[] {
	const { surfaces } = houseLevels[level];
	if (!surfaces) return [];
	const table: SurfaceAssignment = surfaces;
	const assignment = Object.fromEntries(object.slots.map((slot) => [slot, table[slot]]));
	return resolveSurfaces(object, assignment).map((part) => styleHouseStock(part, level));
}
