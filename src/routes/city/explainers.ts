import { defineExplainers } from '../_explainers/types';

const degrees = Math.PI / 180;

/** Ground carrier, reserved holdings and storeys under the city hero. */
export const explainers = defineExplainers({
	landscape: true,
	open: () => new Worker(new URL('./explainers.worker.ts', import.meta.url), { type: 'module' }),
	items: [
		{
			id: 'grid',
			title: 'Ground Grid',
			text: 'The plan grid drapes over the slopes and continues across the river. Blue edges border cells whose centers fall in water. On the banks, the grid aligns with the shore where cell shape allows it.',
			label: 'A small city grid draped over both banks, with blue edges at water cells',
			modules: [
				{
					module: 'world/city-site',
					entry: 'createCityPlan',
					role: 'classifies cells and aligns the bank edges'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectCityTerrain',
					role: 'drapes dry and wet grid edges'
				}
			],
			view: 'iso',
			fit: { bearing: 23 * degrees, elevation: 44 * degrees, fill: 0.91 }
		},
		{
			id: 'parcels',
			title: 'Parcels & Lanes',
			text: 'Six cells reserve space for pedestrian lanes. Two cells share one larger holding, so the lane on their common edge disappears. The other cells split into smaller parcels, each with frontage on a lane.',
			label: 'Six cells in plan showing lane reserves, one merged holding and subdivided parcels',
			modules: [
				{
					module: 'world/city-site',
					entry: 'createCityParcelPlan',
					role: 'reserves lanes and divides the blocks'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectParcelPlanView',
					role: 'draws lane widths and holding outlines'
				}
			],
			view: 'plan',
			fit: { fill: 0.84 }
		},
		{
			id: 'lattice',
			title: 'Vertical Lattice (Storeys)',
			text: 'One horizontal chord marks each storey, with heavier lines every ten. Six columns climb from a one-storey building to a peak above 100 storeys, then step down on the far side.',
			label: 'Six stepped lattice columns from one storey to over one hundred',
			modules: [
				{
					module: 'domain/city-volume',
					entry: 'createCityLattice',
					role: 'shares joints and storey planes'
				},
				{
					module: 'scene/city-volume-projection',
					entry: 'projectStoreyLattice',
					role: 'draws floor chords and decade guides'
				}
			],
			view: 'iso',
			fit: { bearing: 14 * degrees, elevation: 23 * degrees, fill: 0.92 }
		}
	]
});
