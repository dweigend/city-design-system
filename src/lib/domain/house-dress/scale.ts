import { houseScaleDefaults } from '../../../config/house-dress';

export type HouseScale = 'calm' | 'regular' | 'large';

export const houseDressScale = Object.freeze(houseScaleDefaults);

/** Reads the dress tier of a footprint measured in square meters. */
export function readHouseScale(areaM2: number): HouseScale {
	if (areaM2 >= houseDressScale.largeUnitAreaM2) return 'large';
	return areaM2 <= houseDressScale.calmAreaM2 ? 'calm' : 'regular';
}
