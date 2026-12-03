import { defineExplainers } from '../_explainers/types';
import { readCityFit } from './city';
import {
	cityExplainerSteps,
	presentCityScene,
	type CityExplainerId,
	type CityExplainerScene
} from './explainer-scenes';

/** Frames a received city scene with the hero's camera law and presents it like the hero step
 * it follows. */
function compose(id: CityExplainerId) {
	return (scene: CityExplainerScene) => {
		const { data } = scene;
		if (!data) throw new Error('A city scene needs its framing data');
		return {
			...presentCityScene(id, scene),
			fit: readCityFit(data.relief, data.subject, undefined, [0, 0])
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
			title: 'A grid follows the valley',
			text: 'The plan follows the valley and reserves the wet ground. A fixed parcel budget keeps the example to a few blocks. Crossings enter the plan when growth reaches both banks.',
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
			view: cityExplainerSteps.grid.view,
			compose: compose('grid')
		},
		{
			id: 'skyline',
			title: 'A ridge of storeys',
			text: 'Read the skyline from its summit down to one- and two-storey buildings. The peak and its stepped flanks form a ridge even within a small set of parcels.',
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
					role: 'assigns storeys to each column'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityDistricts',
					role: 'draws the stepped envelope'
				}
			],
			view: cityExplainerSteps.skyline.view,
			compose: compose('skyline')
		},
		{
			id: 'lattice',
			title: 'A lattice carries the profile',
			text: 'The lattice shares a plane at each storey. At a distance, ten-storey guides and uprights trace the silhouette. Zoom in to see individual floor chords, joints and braces.',
			label: 'Structural lattice under the district envelope',
			modules: [
				{
					module: 'domain/city-volume',
					entry: 'createCityLattice',
					role: 'builds members on shared storey planes'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityLattice',
					role: 'projects members onto the terrain'
				}
			],
			view: cityExplainerSteps.lattice.view,
			compose: compose('lattice')
		}
	]
});
