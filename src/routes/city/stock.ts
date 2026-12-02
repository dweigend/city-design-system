import { move, PlaceableObject } from '../../lib/core/object';
import { projectBuildingLinks } from '../../lib/scene/paths-projection';
import { readConnectedBuildings, readVerticalCity } from '../../lib/world/vertical-city';
import { readTownHouseStyle } from '../architecture/town';
import { readStoreyElevation } from '../../lib/domain/cell-space';
import type { CityColumn } from '../../lib/domain/city-volume';
import { houseStyles } from '../../lib/domain/house-court';
import type { ParcelPlan } from '../../lib/domain/parcels';
import { houseLevels } from '../../lib/scene/house-projection';
import { type CityDrawable, type projectCityTerrain } from '../../lib/scene/city-volume-projection';
import {
	cityWindow,
	riverCityRecipe,
	type CityGrid,
	type CitySite
} from '../../lib/world/city-site';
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
	terrain: ReturnType<typeof projectCityTerrain>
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
	const blocks = holdings.blocks.map((block, index) => {
		const style = readTownHouseStyle(townHouseSetup, 'mixed', index);
		return {
			block,
			...placeTownBlockHouses(
				{ parcelsByBlock, readParcelSite },
				block,
				townHouseSetup,
				houseStyles[style]
			)
		};
	});
	const snapshot = readVerticalCity(
		site,
		layout,
		columns,
		blocks.flatMap(({ placed }) => placed)
	);
	const shells = readConnectedBuildings(snapshot.stock, snapshot.spans, snapshot.openings);
	const links = projectBuildingLinks(snapshot.spans, terrain);
	const drawables: CityDrawable[] = [];
	const translation = [...terrain.toLocal(0, 0), 0] as const;
	const bearing = -cityWindow(site, layout.plan).bearing;
	let peakHeightM = 0;
	for (const { block, placed } of blocks) {
		const member = columnsById.get(block.memberCellIds[0]);
		if (!member) continue;
		for (const { house, space, groundZ } of placed) {
			const connected = shells.get(space.id);
			if (connected) {
				const top = readStoreyElevation(space, house.storeys);
				peakHeightM = Math.max(peakHeightM, top - groundZ);
				const object = move(
					PlaceableObject.create({
						id: space.id,
						slots: ['mass'],
						parts: connected,
						anchors: [],
						footprint: { width: 0, depth: 0 }
					}),
					translation,
					bearing
				);
				drawables.push(
					...object.parts.map(({ id, shape }): CityDrawable => ({
						...houseLevels.full.surfaces.mass,
						id,
						kind: member.kind,
						drawn: false,
						levels: (top - groundZ) / vertical.levelHeightM,
						role: 'body',
						connected: true,
						shape
					}))
				);
				continue;
			}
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
	return { drawables, links, peakHeightM };
}
