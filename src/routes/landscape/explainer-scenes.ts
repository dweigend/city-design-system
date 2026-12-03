import { Valley } from '$lib/domain/valley';
import {
	projectDrainageGrid,
	projectValleyRelief,
	projectValleyWindow
} from '$lib/scene/valley-projection';
import type { ExplainerScenes } from '../_explainers/types';

const seed = 7463;
const relief = 0.9;
const drainageSpacingM = 100;

// A sloping trough, with higher shoulders on both sides. The linked receivers use the solver.
const catchmentBedM = [
	[84, 66, 52, 35, 18, 30, 47, 64, 83],
	[89, 72, 54, 35, 22, 38, 56, 70, 89],
	[93, 79, 58, 46, 26, 42, 59, 76, 96],
	[96, 79, 61, 43, 30, 48, 64, 81, 102],
	[102, 86, 67, 40, 35, 49, 62, 86, 104],
	[107, 89, 71, 54, 40, 54, 66, 91, 108],
	[114, 94, 77, 61, 46, 56, 74, 94, 112],
	[118, 100, 84, 69, 54, 59, 81, 99, 116],
	[123, 108, 94, 76, 63, 70, 87, 107, 121]
] as const;

/** Builds three independent experiments: uncarved relief, local runoff and a stratified bend. */
export function createLandscapeScenes() {
	return {
		ground: () => ({
			layers: {
				ground: projectValleyRelief(
					Valley.createRelief({ seed, parameters: { relief } }),
					{ origin: [2300, -1800], bearing: 0, length: 4600, width: 3400 },
					1.2
				)
			}
		}),
		water: () => ({
			layers: { receivers: projectDrainageGrid(catchmentBedM.flat(), drainageSpacingM) }
		}),
		strip: () => {
			const valley = Valley.create({ seed, parameters: { sinuosity: 1.28, relief: 0.2 } });
			// Frame the bend along its chord, about 2.3 km downstream of the datum.
			const strip = projectValleyWindow(
				valley,
				{
					origin: [-480, -2290],
					bearing: -2.74,
					length: 1750,
					width: 950
				},
				4.5,
				{ stratified: true, cutDepthM: 50 }
			);
			return { layers: { strip: strip.drawables } };
		}
	} satisfies ExplainerScenes;
}
