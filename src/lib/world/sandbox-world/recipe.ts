import { cityParcelHouseConfig } from '../../../config/city-site';
import type { StoreyProgram } from '../../domain/cell-space';
import {
	createTownStoreyProgram,
	riverCityRecipe,
	type CityVerticalRecipe,
	type ParcelSpaceRecipe
} from '../city-site';

/** Plan subdivision, vertical sizing and optional semantic use program for a sandbox world. */
export type SandboxHouseRecipe = ParcelSpaceRecipe &
	Readonly<{
		key?: string;
		storeyProgram?: (
			parcelId: string,
			baseDatumIndex: number
		) => (datumIndex: number, cellId: string) => StoreyProgram | undefined;
	}>;

/** Uses the Town's retained hall and upper addition schedule, with uses keyed by parcel ID. */
export function townHouseRecipe({
	levelHeightM
}: CityVerticalRecipe = riverCityRecipe): SandboxHouseRecipe {
	const hallHeightM =
		(cityParcelHouseConfig.townHallStoreyHeightM / riverCityRecipe.levelHeightM) * levelHeightM;
	return {
		key: 'town-house-program/1',
		vertical: { levelHeightM, storeyHeightsM: [hallHeightM, levelHeightM - hallHeightM] },
		storeyProgram: createTownStoreyProgram
	};
}
