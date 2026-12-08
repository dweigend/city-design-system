import { required } from '../../../lib/core/invariant';
import type { Vec3 } from '../../../lib/core/geometry';
import {
	createCityLattice,
	readCityColumns,
	type LatticeVariant,
	type StructuralColumn
} from '../../../lib/domain/city-volume';
import {
	projectCityDistricts,
	projectCityTerrain
} from '../../../lib/scene/city-volume-projection';
import { structureProjectionDefaults } from '../../../lib/scene/structure-projection';
import { stockSurfaces } from '../../../lib/scene/surface';
import { createCityHouseStock } from '../../../lib/world/city-growth';
import {
	citySiteParams,
	cityWindow,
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
import type { HouseStructure } from '../../../lib/world/house';
import {
	readHouseBandLoads,
	readHouseOccupancyLoads
} from '../../../lib/world/architecture-structure';

export function buildStructureStudy(
	columns: readonly StructuralColumn[],
	datumZ: number,
	model: LatticeVariant,
	recipe: CityVerticalRecipe
) {
	const lattice = createCityLattice(columns, datumZ, model, recipe);
	return createCityStructure(lattice, datumZ, recipe.levelHeightM);
}

type StudyResult = ReturnType<typeof buildStructureStudy>;
type BandLoads = ReturnType<typeof readHouseBandLoads>;
type HouseStock = ReturnType<typeof createCityHouseStock>;

export function townStudy() {
	const city = createCitySite();
	const layout = readCityGrid(city, citySiteParams.citySize.default);
	const columns = readCityColumns(layout.grid, readCityDistricts(city, layout));
	const quarter = readStructureQuarter(columns);
	const recipe = city.recipe ?? riverCityRecipe;
	const { datumZ } = layout;
	const { levelHeightM } = recipe;
	const holdings = readCityParcels(city, layout);
	const columnsById = new Map(columns.map((column) => [column.planCellId, column]));
	const active = new Set(quarter.map(({ planCellId }) => planCellId));
	const quarterBlocks = holdings.blocks.filter(({ memberCellIds }) =>
		memberCellIds.some((id) => active.has(id))
	);
	const loadOptions = {
		weightKNM3: cityStructureSettings.tributaryWeightKNM3.value,
		linearToleranceM: holdings.linearToleranceM
	};
	const stockByMode = new Map<
		HouseStructure,
		{ stock: HouseStock; loads: Map<string, BandLoads> }
	>();
	const studies = new Map<string, StudyResult>();

	// Full house builds are required for every parcel. Keep only the derived bay loads once
	// each block has run statics, so all study scopes and lattices can reuse the same work.
	function* buildSteps(model: LatticeVariant, town: boolean, structure: HouseStructure = 'stack') {
		const key = `${structure}/${model}/${town}`;
		const cached = studies.get(key);
		if (cached) return cached;
		let source = stockByMode.get(structure);
		if (!source) {
			source = {
				stock: createCityHouseStock(city, layout, holdings, columnsById, {
					structure,
					retainBuildings: false
				}),
				loads: new Map()
			};
			stockByMode.set(structure, source);
		}
		const bandLoads: BandLoads[] = [];
		for (const block of town ? holdings.blocks : quarterBlocks) {
			let loads = source.loads.get(block.id);
			if (!loads) {
				loads = readHouseBandLoads(
					{
						columns: block.memberCellIds.map((id) =>
							required(columnsById.get(id), 'house block column')
						),
						houses: source.stock.readBlock(block).placed
					},
					loadOptions,
					datumZ,
					levelHeightM
				);
				source.loads.set(block.id, loads);
				yield;
			}
			bandLoads.push(loads);
		}
		const lattice = createCityLattice(town ? columns : quarter, datumZ, model, recipe);
		const { graph } = createCityStructure(lattice, datumZ, levelHeightM);
		const result = { graph, loads: readHouseOccupancyLoads(lattice, bandLoads) };
		studies.set(key, result);
		return result;
	}

	let terrain: ReturnType<typeof projectCityTerrain> | undefined;
	const readTerrain = () => (terrain ??= projectCityTerrain(city, layout.grid, layout.plan));
	return {
		buildSteps,
		build(model: LatticeVariant, town: boolean, structure?: HouseStructure) {
			const steps = buildSteps(model, town, structure);
			let next = steps.next();
			while (!next.done) next = steps.next();
			return next.value;
		},
		context() {
			const { toLocal, drawables } = readTerrain();
			return {
				drawables,
				translation: [...toLocal(0, 0), 0] as Vec3,
				radians: -cityWindow(city, layout.plan).bearing
			};
		},
		stock() {
			const { drawables } = projectCityDistricts(
				columns,
				datumZ,
				readTerrain(),
				undefined,
				undefined,
				undefined,
				levelHeightM
			);
			return drawables
				.filter(({ role }) => role === 'block')
				.map((part) => ({
					...part,
					color: stockSurfaces.veil.color,
					fillAlpha: structureProjectionDefaults.stockFillOpacity,
					stroke: part.stroke && {
						...part.stroke,
						color: stockSurfaces.veil.stroke,
						opacity: structureProjectionDefaults.stockStrokeOpacity
					}
				}));
		}
	};
}
