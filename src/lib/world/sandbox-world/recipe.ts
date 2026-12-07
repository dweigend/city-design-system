import { defaults } from '../../../config/house-site';
import { Random } from '../../core/random';
import type { StoreyProgram } from '../../domain/cell-space';
import { riverCityRecipe, type CityVerticalRecipe, type ParcelSpaceRecipe } from '../city-site';

/** Plan subdivision, vertical sizing and optional semantic use program for a sandbox world. */
export type SandboxHouseRecipe = ParcelSpaceRecipe &
	Readonly<{
		key?: string;
		storeyProgram?: (
			parcelId: string,
			baseDatumIndex: number
		) => (datumIndex: number, cellId: string) => StoreyProgram | undefined;
	}>;

const profiles: readonly (readonly StoreyProgram['use'][])[] = [
	['public', 'workshop', 'office'],
	['office', 'housing'],
	['city-farm', 'greenhouse']
];

/** Uses the Town's retained hall and upper addition schedule, with uses keyed by parcel ID. */
export function townHouseRecipe({
	levelHeightM
}: CityVerticalRecipe = riverCityRecipe): SandboxHouseRecipe {
	const hallHeightM = (defaults.publicStoreyHeightM / riverCityRecipe.levelHeightM) * levelHeightM;
	return {
		key: 'town-house-program/1',
		vertical: { levelHeightM, storeyHeightsM: [hallHeightM, levelHeightM - hallHeightM] },
		storeyProgram(parcelId, baseDatumIndex) {
			const random = Random.create({
				seed: /* Exact arithmetic: parcel programs are seed-independent. */ 0
			})
				.derive(parcelId)
				.derive('storey-program');
			const profile = profiles[Math.floor(random.number() * profiles.length)];
			return (datumIndex) => {
				const band = Math.max(0, datumIndex - baseDatumIndex);
				return {
					phase: band === 0 ? 'retained' : 'addition',
					use: profile[Math.min(band, profile.length - 1)]
				};
			};
		}
	};
}
