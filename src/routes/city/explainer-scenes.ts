import {
	cityVolumeParams,
	createCityLattice,
	createCityTaper,
	readCityColumns,
	type DistrictKind
} from '$lib/domain/city-volume';
import {
	cityCameraMinimumWidthM,
	cityPresentation,
	projectCityDistricts,
	projectCityLattice,
	projectCityTerrain,
	type CityDrawable,
	type FocusChoice
} from '$lib/scene/city-volume-projection';
import type { View, ViewFit } from '$lib/scene/stage';
import {
	cityPlanVariants,
	cityParcelBudget,
	cityscapeRecipe,
	citySiteParams,
	createCitySite,
	readCityscapeDistricts,
	readCityGrid,
	readCityParcels,
	riverCityRecipe
} from '$lib/world/city-site';
import type { ExplainerScene, ExplainerScenes } from '../_explainers/types';
import {
	readCityPlanDrawables,
	readCitySubject,
	readCitySubjectPoints,
	readCityStepFocus
} from './city';

type Step = Readonly<{ view: View; step: '01' | '02' | '04'; focus?: FocusChoice }>;

/** The hero step each city explainer follows, with its camera projection and focus. The page
 * and its worker share them: the worker measures the subject in that view and sends only what
 * that focus draws. */
export const cityExplainerSteps = {
	grid: { view: 'plan', step: '01' },
	skyline: { view: 'iso', step: '02' },
	lattice: { view: 'iso', step: '04', focus: 'lattice' }
} as const satisfies Record<string, Step>;

/** The id of a city explainer. */
export type CityExplainerId = keyof typeof cityExplainerSteps;

/** Cloneable values the page needs to frame and present a city scene like the hero. */
export type CityExplainerData = Readonly<{
	relief: number;
	maxProfileScale: number;
	levelHeightM: number;
	storeysPerLevel: number;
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

/** Presents a city scene like the hero step it follows: the same focus levels and height
 * profile over the same drawables. The presentation holds functions, so the worker and the page
 * each build it from the scene. */
export function presentCityScene(id: CityExplainerId, { layers, data }: CityExplainerScene) {
	if (!data) throw new Error('A city scene needs its framing data');
	const { step, focus }: Step = cityExplainerSteps[id];
	const { terrain = [], plan = [], members = [] } = layers;
	// The envelope keeps the focus metadata of every district drawable across the worker boundary.
	const envelope = (layers.envelope ?? []) as readonly CityDrawable[];
	const ground = [...terrain, ...plan];
	return {
		drawables: [...ground, ...envelope, ...members],
		presentation: cityPresentation({
			terrain: ground,
			envelope,
			members,
			focus: readCityStepFocus(step, data.shares, plan, focus).active,
			peak: step === '01' ? 0 : data.peak,
			relief: data.relief,
			trueScale: false,
			maxProfileScale: data.maxProfileScale,
			levelHeightM: data.levelHeightM,
			storeysPerLevel: data.storeysPerLevel,
			taper: cityVolumeParams.taper.default
		})
	};
}

/** Any viewport serves to ask what a focus draws: it hides the same drawables at every scale. */
const probeViewport = {
	width: cityCameraMinimumWidthM,
	metersPerPixel: 1,
	center: [0, 0, 0]
} as const;

/** Drops what the scene's focus never draws, such as the stock boxes behind a full envelope and
 * the shade they cast. A still then carries its picture and nothing else. */
function keepShown(id: CityExplainerId, scene: CityExplainerScene): CityExplainerScene {
	const { drawables, presentation } = presentCityScene(id, scene);
	const styled = presentation(probeViewport);
	const shown = new Set(drawables.filter((_, index) => styled[index].visible !== false));
	return {
		layers: Object.fromEntries(
			Object.entries(scene.layers).map(([name, parts]) => [
				name,
				parts.filter((part) => shown.has(part))
			])
		),
		data: scene.data
	};
}

/** Builds the three city scenes on one site and one carrier: the plan across the water at the
 * chapter parcel budget, its stepped skyline and the lattice that supports it. The scenes follow the hero's steps 01, 02 and 04 and hold only the
 * drawables those steps show. */
export function createCityScenes() {
	const readCity = once(() => createCitySite(undefined, { seed, recipe: cityscapeRecipe }));

	function settle(view: View) {
		const city = readCity();
		const recipe = city.recipe ?? riverCityRecipe;
		const plan = readCityGrid(city, citySize.default, variant, seed, cityParcelBudget.default);
		const terrain = projectCityTerrain(city, plan.grid, plan.plan);
		const districts = readCityscapeDistricts(city, plan);
		const columns = readCityColumns(plan.grid, districts, cityVolumeParams.storeys.max);
		const { relief } = city.valley.parameters;
		const data: CityExplainerData = {
			relief,
			maxProfileScale: terrain.autoHeightScale,
			levelHeightM: recipe.levelHeightM,
			storeysPerLevel: recipe.storeysPerLevel,
			peak: districts.peakHeight,
			shares: districts.shares,
			subject: readCitySubject(
				view,
				relief,
				readCitySubjectPoints(columns, plan.datumZ, terrain, recipe.levelHeightM)
			)
		};
		const holdings = readCityParcels(city, plan);
		const { planLines, parcelDrawables } = readCityPlanDrawables(
			terrain,
			plan.selectedCrossings,
			holdings
		);
		const layers = {
			terrain: terrain.drawables,
			plan: [...planLines, ...parcelDrawables]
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

	return {
		grid: (): CityExplainerScene => {
			const { layers, data } = settle(cityExplainerSteps.grid.view);
			return keepShown('grid', { layers, data });
		},
		skyline: (): CityExplainerScene => {
			const settled = settle(cityExplainerSteps.skyline.view);
			return keepShown('skyline', {
				layers: { ...settled.layers, envelope: envelope(settled).drawables },
				data: settled.data
			});
		},
		lattice: (): CityExplainerScene => {
			const settled = settle(cityExplainerSteps.lattice.view);
			const { taper, drawables } = envelope(settled);
			const lattice = createCityLattice(settled.columns, settled.plan.datumZ, latticeVariant, {
				...settled.recipe,
				maxLevels: cityVolumeParams.storeys.max
			});
			return keepShown('lattice', {
				layers: {
					...settled.layers,
					envelope: drawables,
					members: projectCityLattice(lattice, settled.terrain, taper, {
						datumZ: settled.plan.datumZ,
						levelHeightM: settled.recipe.levelHeightM
					}).drawables
				},
				data: settled.data
			});
		}
	} satisfies ExplainerScenes;
}
