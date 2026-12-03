import {
	createCityLattice,
	createCityTaper,
	readCityColumns,
	type DistrictKind
} from '$lib/domain/city-volume';
import {
	projectCityDistricts,
	projectCityLattice,
	projectCityTerrain
} from '$lib/scene/city-volume-projection';
import type { View, ViewFit } from '$lib/scene/stage';
import {
	cityPlanVariants,
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	riverCityRecipe
} from '$lib/world/city-site';
import type { ExplainerScene, ExplainerScenes } from '../_explainers/types';
import { readCitySubject, readCitySubjectPoints } from './city';

/** The camera projection of each city explainer, shared by the page and its worker because the
 * worker measures the subject in that view. */
export const cityExplainerViews = {
	grid: 'plan',
	skyline: 'iso',
	lattice: 'iso'
} as const satisfies Record<string, View>;

/** Cloneable values the page needs to frame and present a city scene like the hero. */
export type CityExplainerData = Readonly<{
	relief: number;
	maxProfileScale: number;
	levelHeightM: number;
	peak: number;
	shares: Readonly<Record<DistrictKind, number>>;
	subject: ViewFit['subject'];
}>;

/** A city scene with the data that crosses the worker boundary beside its layers. */
export type CityExplainerScene = ExplainerScene<CityExplainerData>;

const { citySize, seed: seedParam } = citySiteParams;
const seed = seedParam.default;
const variant = cityPlanVariants[0];
/** The lattice model drawn in the third explainer, the hero's default for this plan family. */
const latticeVariant = 'braced';

function once<T>(build: () => T) {
	let value: { built: T } | undefined;
	return () => (value ??= { built: build() }).built;
}

/** Builds the three city scenes on one site and one carrier: the plan across the water at the
 * default size, the stepped districts of the smallest city with a center, and the lattice under
 * the default town. The scenes follow the hero's steps 01, 02 and 04. */
export function createCityScenes() {
	const readCity = once(() => createCitySite(undefined, { seed }));

	function settle(size: number, view: View) {
		const city = readCity();
		const recipe = city.recipe ?? riverCityRecipe;
		const plan = readCityGrid(city, size, variant, seed);
		const terrain = projectCityTerrain(city, plan.grid, plan.plan);
		const districts = readCityDistricts(city, plan, seed);
		const columns = readCityColumns(plan.grid, districts);
		const { relief } = city.valley.parameters;
		const data: CityExplainerData = {
			relief,
			maxProfileScale: terrain.autoHeightScale,
			levelHeightM: recipe.levelHeightM,
			peak: districts.peakHeight,
			shares: districts.shares,
			subject: readCitySubject(
				view,
				relief,
				readCitySubjectPoints(columns, plan.datumZ, terrain, recipe.levelHeightM)
			)
		};
		const layers = {
			terrain: terrain.drawables,
			plan: terrain.projectWetPlan(plan.selectedCrossings)
		};
		return { plan, recipe, terrain, columns, layers, data };
	}

	function envelope({ plan, recipe, terrain, columns }: ReturnType<typeof settle>) {
		const taper = createCityTaper(columns, plan.datumZ, recipe.levelHeightM);
		const { drawables } = projectCityDistricts(
			columns,
			plan.datumZ,
			terrain,
			taper,
			seed,
			undefined,
			recipe.levelHeightM
		);
		return { taper, drawables };
	}

	/** The smallest city size on the slider whose built area grows a center. */
	function readCitySize() {
		const city = readCity();
		for (let size = citySize.default; size < citySize.max; size += citySize.step) {
			const plan = readCityGrid(city, size, variant, seed);
			if (readCityDistricts(city, plan, seed).settlement === 'city') return size;
		}
		return citySize.max;
	}

	return {
		grid: (): CityExplainerScene => {
			const { layers, data } = settle(citySize.default, cityExplainerViews.grid);
			return { layers, data };
		},
		skyline: (): CityExplainerScene => {
			const settled = settle(readCitySize(), cityExplainerViews.skyline);
			return {
				layers: { ...settled.layers, envelope: envelope(settled).drawables },
				data: settled.data
			};
		},
		lattice: (): CityExplainerScene => {
			const settled = settle(citySize.default, cityExplainerViews.lattice);
			const { taper, drawables } = envelope(settled);
			const lattice = createCityLattice(
				settled.columns,
				settled.plan.datumZ,
				latticeVariant,
				settled.recipe
			);
			return {
				layers: {
					...settled.layers,
					envelope: drawables,
					members: projectCityLattice(lattice, settled.terrain, taper).drawables
				},
				data: settled.data
			};
		}
	} satisfies ExplainerScenes;
}
