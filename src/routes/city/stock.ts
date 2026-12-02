import { readStoreyElevation } from '../../lib/domain/cell-space';
import type { CityColumn } from '../../lib/domain/city-volume';
import { houseStyles } from '../../lib/domain/house-court';
import type { ParcelPlan } from '../../lib/domain/parcels';
import { houseLevels } from '../../lib/scene/house-projection';
import { type CityDrawable, type projectCityTerrain } from '../../lib/scene/city-volume-projection';
import { riverCityRecipe, type CityGrid, type CitySite } from '../../lib/world/city-site';
import {
	createCityHouseRecipe,
	createTownParcelSites,
	placeTownBlockHouses,
	readCityParkMask
} from '../../lib/world/house-site';
import { townHouseSetup } from '../town/stock';

export function readCityStock(
	site: CitySite,
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: readonly CityColumn[],
	terrain: Pick<ReturnType<typeof projectCityTerrain>, 'toLocal'>
) {
	const vertical = site.recipe ?? riverCityRecipe;
	const columnsById = new Map(columns.map((column) => [column.planCellId, column]));
	const { parcelsByBlock } = readCityParkMask(holdings, site, layout.seed);
	const readParcelSite = createTownParcelSites(
		holdings,
		columnsById,
		layout.datumZ,
		([x, y]) => site.sampleGround(x, y).height,
		createCityHouseRecipe(vertical)
	);
	const drawables: CityDrawable[] = [];
	let peakHeightM = 0;
	for (const block of holdings.blocks) {
		const { placed } = placeTownBlockHouses(
			{ parcelsByBlock, readParcelSite },
			block,
			townHouseSetup,
			houseStyles[townHouseSetup.style]
		);
		const member = columnsById.get(block.memberCellIds[0]);
		if (!member) continue;
		for (const { house, space, groundZ } of placed) {
			for (const [index, { id, fromStorey, toStorey }] of house.cells.entries()) {
				if (toStorey <= fromStorey) continue;
				const bottom = readStoreyElevation(space, fromStorey);
				const top = readStoreyElevation(space, toStorey);
				const levels = (top - bottom) / vertical.levelHeightM;
				peakHeightM = Math.max(peakHeightM, top - bottom);
				const shape = {
					kind: 'prism' as const,
					polygon: space.cells[index].quad.map(([x, y]) => terrain.toLocal(x, y)),
					base: fromStorey === 0 ? groundZ : bottom,
					top
				};
				for (const role of ['body', 'block'] as const) {
					drawables.push({
						...houseLevels.full.surfaces.mass,
						id: JSON.stringify([space.id, id, role]),
						kind: member.kind,
						drawn: false,
						levels,
						role,
						shape
					});
				}
			}
		}
	}
	return { drawables, peakHeightM };
}
