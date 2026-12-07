import { districtLevels, maximumLevelStep } from '../../domain/city-volume';
import { TerrainGrid } from '../../domain/terrain-grid';
import { createParcelStoreySizing } from '../../domain/cell-space';
import { readCityDistricts, readParcelStoreyWindow } from '../city-site';
import { required } from '../../core/invariant';
import type { GrowthCarrier } from './carrier';
import type { createStock } from './history';
import type { CityGrowthBuilding, CityGrowthHolding } from './types';

type Stock = ReturnType<typeof createStock>;
type DistrictHolding = Pick<CityGrowthHolding, 'memberCellIds'>;

export function readBuildingRoof(building: CityGrowthBuilding) {
	return Math.max(
		...building.parts
			.filter(({ kind }) => kind === 'storey')
			.map(({ datumIndex }) => datumIndex + 1)
	);
}

function readNeighborCells(carrier: GrowthCarrier, { memberCellIds }: DistrictHolding) {
	const members = new Set(memberCellIds);
	const neighbors = new Set<string>();
	for (const cell of members) {
		for (const neighbor of carrier.neighborsByCell.get(cell) ?? [])
			if (neighbor !== null && !members.has(neighbor)) neighbors.add(neighbor);
	}
	return neighbors;
}

function readRoofsByCell(stock: Stock, cells?: ReadonlySet<string>) {
	const roofs = new Map<string, number>();
	for (const [id, building] of stock.buildings) {
		let roof: number | undefined;
		for (const cell of stock.holdings.get(id)?.memberCellIds ?? []) {
			if (cells && !cells.has(cell)) continue;
			roof ??= readBuildingRoof(building);
			roofs.set(cell, Math.max(roofs.get(cell) ?? -Infinity, roof));
		}
	}
	return roofs;
}

function readRoofCap(
	carrier: GrowthCarrier,
	cells: ReadonlySet<string>,
	roofs: ReadonlyMap<string, number>
) {
	let roof = Infinity;
	for (const cell of cells) roof = Math.min(roof, roofs.get(cell) ?? Infinity);
	return roof + maximumLevelStep * carrier.vertical.storeysPerLevel;
}

export function readInitialStoreyWindow(
	carrier: GrowthCarrier,
	stock: Stock,
	holding: DistrictHolding,
	groundZ: number,
	initialStoreys: number
) {
	const detached = readAllowedStoreys(carrier, holding, groundZ, () => districtLevels.detached);
	if (detached.end - detached.first < initialStoreys)
		return readStoreyCaps(carrier, stock, holding)(holding, groundZ);
	const neighbors = readNeighborCells(carrier, holding);
	return {
		first: detached.first,
		end: Math.min(detached.end, readRoofCap(carrier, neighbors, readRoofsByCell(stock, neighbors)))
	};
}

export function readStoreyCaps(carrier: GrowthCarrier, stock: Stock, pending?: DistrictHolding) {
	const roofs = readRoofsByCell(stock);
	const ranked = new Set(roofs.keys());
	for (const cell of pending?.memberCellIds ?? []) ranked.add(cell);
	const rankedCellIds = [...ranked];
	const futureFringe = rankedCellIds.filter((id) =>
		carrier.neighborsByCell
			.get(id)
			?.some(
				(neighbor) =>
					neighbor !== null && carrier.neighborsByCell.has(neighbor) && !ranked.has(neighbor)
			)
	);
	const grid = TerrainGrid.select(carrier.layout.grid, rankedCellIds);
	const districts = readCityDistricts(
		carrier.site,
		{
			grid,
			growth: { planScope: carrier.planScope, rankedCellIds, futureFringe }
		},
		carrier.layout.seed
	);
	return (holding: DistrictHolding, groundZ: number) => {
		const window = readAllowedStoreys(carrier, holding, groundZ, (id) =>
			ranked.has(id)
				? (districts.cell(id)?.levels ?? districtLevels.detached)
				: districtLevels.detached
		);
		return {
			first: window.first,
			end: Math.min(window.end, readRoofCap(carrier, readNeighborCells(carrier, holding), roofs))
		};
	};
}

export function readAllowedStoreys(
	{ columns, vertical, datumZ }: GrowthCarrier,
	{ memberCellIds }: DistrictHolding,
	groundZ: number,
	readLevels?: (id: string) => number
) {
	const members = memberCellIds.map((id) => required(columns.get(id), 'growth column'));
	const { baseLevel, roofLevel } = readParcelStoreyWindow(
		members,
		datumZ,
		vertical.levelHeightM,
		readLevels && ((column) => readLevels(column.planCellId))
	);
	const sizing = createParcelStoreySizing(vertical, datumZ, baseLevel, roofLevel, groundZ);
	const end = roofLevel * vertical.storeysPerLevel;
	return { first: sizing.status === 'sized' ? sizing.datumIndex : end, end };
}
