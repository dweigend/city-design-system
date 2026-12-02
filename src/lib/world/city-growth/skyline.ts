import { districtLevels, maximumLevelStep } from '../../domain/city-volume';
import { TerrainGrid } from '../../domain/terrain-grid';
import { readCityDistricts } from '../city-site';
import { createParcelStoreySizing, readParcelStoreyWindow } from '../house-site';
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

export function readStoreyCaps(carrier: GrowthCarrier, stock: Stock, pending?: DistrictHolding) {
	const { storeysPerLevel } = carrier.vertical;
	const neighborStepStoreys = maximumLevelStep * storeysPerLevel;
	const ranked = new Set<string>();
	const roofByCell = new Map<string, number>();
	for (const [id, building] of stock.buildings) {
		const roof = readBuildingRoof(building);
		for (const cell of stock.holdings.get(id)?.memberCellIds ?? []) {
			ranked.add(cell);
			roofByCell.set(cell, Math.max(roof, roofByCell.get(cell) ?? -Infinity));
		}
	}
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
		let end = window.end;
		for (const cell of holding.memberCellIds) {
			for (const neighbor of carrier.neighborsByCell.get(cell) ?? []) {
				if (neighbor === null || holding.memberCellIds.includes(neighbor)) continue;
				const roof = roofByCell.get(neighbor);
				if (roof !== undefined) end = Math.min(end, roof + neighborStepStoreys);
			}
		}
		return { first: window.first, end };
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
