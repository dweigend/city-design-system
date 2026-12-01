import type { Vec2, Vec3 } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import {
	createCityLattice,
	readCityColumns,
	type LatticeVariant,
	type StructuralColumn
} from '../../../lib/domain/city-volume';
import { houseStyles } from '../../../lib/domain/house-court';
import {
	projectCityDistricts,
	projectCityTerrain
} from '../../../lib/scene/city-volume-projection';
import { structureProjectionDefaults } from '../../../lib/scene/structure-projection';
import { stockSurfaces } from '../../../lib/scene/surface';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityParcels,
	riverCityRecipe,
	type CityVerticalRecipe
} from '../../../lib/world/city-site';
import {
	cityStructureSettings,
	createCityStructure,
	readStructureQuarter
} from '../../../lib/world/city-structure';
import {
	createTownParcelSites,
	placeTownBlockHouses,
	readHouseOccupancyLoads,
	townHouseRecipe,
	type HouseLoadBlock
} from '../../../lib/world/house-site';

export function buildStructureStudy(
	columns: readonly StructuralColumn[],
	datumZ: number,
	model: LatticeVariant,
	recipe: CityVerticalRecipe
) {
	const lattice = createCityLattice(columns, datumZ, model, recipe);
	return createCityStructure(lattice, datumZ, recipe.levelHeightM);
}

export function townStudy() {
	const city = createCitySite();
	const layout = readCityGrid(city, citySiteParams.citySize.default);
	const columns = readCityColumns(layout.grid, readCityDistricts(city, layout));
	const quarter = readStructureQuarter(columns);
	const recipe = city.recipe ?? riverCityRecipe;
	const terrain = projectCityTerrain(city, layout.grid, layout.plan);
	const toLocal = ([x, y, z]: Vec3): Vec3 => [...terrain.toLocal(x, y), z];
	const loadBlocks = new Map<boolean, readonly HouseLoadBlock[]>();
	const holdings = readCityParcels(city, layout);
	const columnsById = new Map(columns.map((column) => [column.planCellId, column]));
	const parcelsByBlock = Map.groupBy(holdings.parcels, ({ blockId }) => blockId);
	const groundAt = ([x, y]: Vec2) => city.sampleGround(x, y).height;
	const readParcelSite = createTownParcelSites(
		holdings,
		columnsById,
		layout.datumZ,
		groundAt,
		townHouseRecipe(recipe)
	);

	function occupancy(selected: readonly StructuralColumn[]) {
		const active = new Set(selected.map(({ planCellId }) => planCellId));
		return holdings.blocks
			.filter(({ memberCellIds }) => memberCellIds.some((id) => active.has(id)))
			.map((block): HouseLoadBlock => ({
				columns: block.memberCellIds.map((id) =>
					required(columnsById.get(id), 'house block column')
				),
				houses: placeTownBlockHouses(
					{ parcelsByBlock, readParcelSite },
					block,
					{ seed: layout.seed },
					houseStyles.neutral
				).placed
			}));
	}

	return {
		terrain,
		toLocal,
		build: (model: LatticeVariant, town: boolean) => {
			const selected = town ? columns : quarter;
			const blocks = loadBlocks.get(town) ?? occupancy(selected);
			loadBlocks.set(town, blocks);
			const lattice = createCityLattice(selected, layout.datumZ, model, recipe);
			const { graph } = createCityStructure(lattice, layout.datumZ, recipe.levelHeightM);
			const loads = readHouseOccupancyLoads(lattice, blocks, {
				weightKNM3: cityStructureSettings.tributaryWeightKNM3.value,
				linearToleranceM: holdings.linearToleranceM
			});
			return { graph, loads };
		},
		stock: () => {
			const { drawables } = projectCityDistricts(
				columns,
				layout.datumZ,
				terrain,
				undefined,
				undefined,
				undefined,
				recipe.levelHeightM
			);
			return drawables.flatMap((part) => {
				if (part.role === 'block') {
					return [
						{
							...part,
							color: stockSurfaces.veil.color,
							fillAlpha: structureProjectionDefaults.stockFillOpacity,
							stroke: part.stroke && {
								...part.stroke,
								color: stockSurfaces.veil.stroke,
								opacity: structureProjectionDefaults.stockStrokeOpacity
							}
						}
					];
				}
				return [];
			});
		}
	};
}
