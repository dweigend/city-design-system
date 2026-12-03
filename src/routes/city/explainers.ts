import { cityVolumeParams } from '$lib/domain/city-volume';
import {
	cityPresentation,
	type CityDrawable,
	type FocusChoice
} from '$lib/scene/city-volume-projection';
import { defineExplainers } from '../_explainers/types';
import { readCityFit, readCityStepFocus } from './city';
import { cityExplainerViews, type CityExplainerScene } from './explainer-scenes';

/** Frame width in meters of the lattice explainer: close enough to read single members. */
const latticeFrameWidthM = 700;

/** Frames and presents a received city scene like the hero step it follows: the same focus
 * levels, height profile and camera law. These hold functions, so they are built on the page. */
function compose(step: '01' | '02' | '04', focus?: FocusChoice, width?: number) {
	return ({ layers, data }: CityExplainerScene) => {
		if (!data) throw new Error('A city scene needs its framing data');
		const { terrain = [], plan = [], members = [] } = layers;
		// The worker's envelope keeps the focus metadata of every district drawable.
		const envelope = (layers.envelope ?? []) as readonly CityDrawable[];
		const ground = [...terrain, ...plan];
		return {
			drawables: [...ground, ...envelope, ...members],
			fit: readCityFit(data.relief, data.subject, width, [0, 0]),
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
				taper: cityVolumeParams.taper.default
			})
		};
	};
}

/** The three explainers under the city hero, following its steps Plan, Districts and Lattice. */
export const explainers = defineExplainers({
	landscape: true,
	open: () => new Worker(new URL('./explainers.worker.ts', import.meta.url), { type: 'module' }),
	items: [
		{
			id: 'grid',
			title: 'A grid across the water',
			text: 'The 60 m plan grid continues over the river, its tributaries and lakes. Buildings take dry cells only. Growth reaches the other bank through selected crossings, drawn along grid edges or straight between two bank nodes.',
			label: 'City plan grid with water cells and bridges',
			modules: [
				{
					module: 'world/city-site',
					entry: 'readCityGrid',
					role: 'selects the grown plan and crossings'
				},
				{
					module: 'domain/terrain-grid',
					entry: 'TerrainGrid',
					role: 'holds the plan cells on the ground'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityTerrain',
					role: 'drapes plan and water cells'
				}
			],
			view: cityExplainerViews.grid,
			compose: compose('01')
		},
		{
			id: 'skyline',
			title: 'Size sets the skyline',
			text: 'Built-up area decides the districts. A village keeps two storeys, a town adds six-storey blocks, and only a city of several square kilometers grows a center that falls in steps from its peak to the block eaves.',
			label: 'Stepped district heights from detached houses to the center',
			modules: [
				{
					module: 'world/city-site',
					entry: 'readCityDistricts',
					role: 'ranks cells into districts by area'
				},
				{
					module: 'domain/city-volume',
					entry: 'readCityColumns',
					role: 'sets levels per column'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityDistricts',
					role: 'draws the stepped envelope'
				}
			],
			view: cityExplainerViews.skyline,
			compose: compose('02')
		},
		{
			id: 'lattice',
			title: 'A lattice carries the profile',
			text: 'A coarse lattice rises on shared 7 m levels and follows the plan up to the district heights. Each plan grid offers its compatible lattice models, and plots and finer grids build on the same members.',
			label: 'Structural lattice under the district envelope',
			modules: [
				{
					module: 'domain/city-volume',
					entry: 'createCityLattice',
					role: 'builds members on shared levels'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityLattice',
					role: 'projects members onto the terrain'
				}
			],
			view: cityExplainerViews.lattice,
			compose: compose('04', 'lattice', latticeFrameWidthM)
		}
	]
});
