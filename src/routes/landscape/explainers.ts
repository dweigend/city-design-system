import { defineExplainers } from '../_explainers/types';

const degrees = Math.PI / 180;
/** The hero's bearing, so the three pictures read as parts of the picture above them. */
const bearing = 28 * degrees;

/** The three explainers under the landscape hero: one valley as its ground, its water in plan
 * and the block the stage draws. */
export const explainers = defineExplainers({
	landscape: true,
	open: () => new Worker(new URL('./explainers.worker.ts', import.meta.url), { type: 'module' }),
	items: [
		{
			id: 'ground',
			title: 'Ground from drainage',
			text: 'A seed, sinuosity and relief shape the base terrain of a catchment. A drainage solve then gives every point a downstream receiver and fills each basin to its lowest outlet. The view shows that solved ground alone, with contour bands at true heights.',
			label: 'Valley ground with contour bands and no water',
			modules: [
				{
					module: 'domain/valley',
					entry: 'Valley.createCatchment',
					role: 'seeds the catchment and solves drainage'
				},
				{
					module: 'scene/valley-projection',
					entry: 'projectValley',
					role: 'samples heights and sets the contour interval'
				}
			],
			view: 'iso',
			fit: { bearing, elevation: 39 * degrees, fill: 0.96 }
		},
		{
			id: 'water',
			title: 'Water from runoff',
			text: 'The receiver graph yields the trunk, its tributaries, junctions and lake outlets. Runoff sets the discharge of each reach, and discharge sets its wet width. A prepared catchment is reused across runoff values, so a new runoff only redraws the water.',
			label: 'River, tributaries and lakes on the valley ground in plan',
			modules: [
				{
					module: 'domain/valley',
					entry: 'ValleyCatchment',
					role: 'sizes reaches and lakes for one runoff'
				},
				{
					module: 'domain/river-metrics',
					entry: 'measureRiver',
					role: 'measures channel length and sinuosity'
				}
			],
			view: 'plan',
			fit: { fill: 0.9 }
		},
		{
			id: 'strip',
			title: 'A strip for the stage',
			text: 'The projector cuts a metric window out of the valley and turns ground, water and cut sides into indexed meshes. Heights are exaggerated for the drawing, while relief and lake area keep reporting true meters. Geometry names slots, and the scene assigns their colors.',
			label: 'Cut block of the valley with ground, water and earth sides',
			modules: [
				{
					module: 'scene/valley-projection',
					entry: 'projectValleyWindow',
					role: 'projects a metric window as meshes'
				},
				{ module: 'scene/surface', entry: 'landscape', role: 'assigns colors to the slots' },
				{ module: 'scene/stage', entry: 'Stage', role: 'draws contours at true heights' }
			],
			view: 'iso',
			fit: { bearing, elevation: 30 * degrees, fill: 0.85 }
		}
	]
});
