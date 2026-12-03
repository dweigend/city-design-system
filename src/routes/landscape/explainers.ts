import { defineExplainers } from '../_explainers/types';

const degrees = Math.PI / 180;

/** Three small experiments under the landscape hero. */
export const explainers = defineExplainers({
	landscape: true,
	open: () => new Worker(new URL('./explainers.worker.ts', import.meta.url), { type: 'module' }),
	items: [
		{
			id: 'ground',
			title: 'Hills from seeded relief',
			text: 'The seed sets the position, spread and orientation of the uplifts. Their overlapping slopes form ridges and foothills. Contours trace the resulting surface before water carves it.',
			label: 'Contoured hills and foothills before channel incision',
			modules: [
				{ module: 'domain/valley', entry: 'Valley.createRelief', role: 'samples uncarved relief' },
				{
					module: 'scene/valley-projection',
					entry: 'projectValleyRelief',
					role: 'draws the contoured surface'
				}
			],
			view: 'iso',
			fit: { bearing: 26 * degrees, elevation: 42 * degrees, fill: 0.91 }
		},
		{
			id: 'water',
			title: 'Runoff joins downhill',
			text: 'Each arrow points to a downstream receiver. Water collects from both slopes in the low trough and leaves at the open edge. Heavier arrows mark links that collect runoff from a larger area.',
			label: 'Thin runoff arrows on two slopes feed a heavier center flow',
			modules: [
				{
					module: 'domain/valley',
					entry: 'createDrainageGrid',
					role: 'routes and accumulates local runoff'
				},
				{
					module: 'scene/valley-projection',
					entry: 'projectDrainageGrid',
					role: 'shows receivers and contributing area'
				}
			],
			view: 'iso',
			fit: { bearing: 8 * degrees, elevation: 60 * degrees, fill: 0.9 }
		},
		{
			id: 'strip',
			title: 'A meander in section',
			text: 'One bend sits in a cut block. The top traces the wet channel, and the exposed sides show the contacts between humus, sandstone, limestone and bedrock.',
			label: 'A river bend in a block with four visible sediment bands',
			modules: [
				{
					module: 'domain/valley',
					entry: 'createSedimentProfile',
					role: 'places contacts between sediment layers'
				},
				{
					module: 'scene/valley-projection',
					entry: 'projectValleyWindow',
					role: 'cuts a stratified window around the bend'
				}
			],
			view: 'iso',
			fit: { bearing: 25 * degrees, elevation: 35 * degrees, fill: 0.88 }
		}
	]
});
