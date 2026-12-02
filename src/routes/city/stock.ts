import { readStoreyElevation } from '../../lib/domain/cell-space';
import { columnRoof, type CityColumn } from '../../lib/domain/city-volume';
import type { ParcelPlan } from '../../lib/domain/parcels';
import {
	houseLevels,
	projectConnectedHouse,
	urbanDetailedHouseCap,
	urbanFrameTriangleBudget
} from '../../lib/scene/house-projection';
import {
	readCityStockWindow,
	type CityDrawable,
	type projectCityTerrain
} from '../../lib/scene/city-volume-projection';
import { projectBuildingLinks } from '../../lib/scene/paths-projection';
import { readDrawableTriangleCount, type Drawable } from '../../lib/scene/surface';
import {
	cityWindow,
	riverCityRecipe,
	type CityGrid,
	type CitySite
} from '../../lib/world/city-site';
import { createCityHouseStock, type PlacedParcelHouse } from '../../lib/world/house-site';
import {
	readConnectedBuildings,
	readVerticalCity,
	readVisibleVerticalLinks
} from '../../lib/world/vertical-city';

type Terrain = ReturnType<typeof projectCityTerrain>;

function stockBoxes(
	{ space, house, groundZ }: PlacedParcelHouse,
	kind: CityDrawable['kind'],
	terrain: Terrain,
	levelHeightM: number
) {
	return house.cells.flatMap(({ id, fromStorey, toStorey }, index): CityDrawable[] => {
		if (toStorey <= fromStorey) return [];
		const bottom = readStoreyElevation(space, fromStorey);
		const top = readStoreyElevation(space, toStorey);
		const shape = {
			kind: 'prism' as const,
			polygon: space.cells[index].quad.map(([x, y]) => terrain.toLocal(x, y)),
			base: fromStorey === 0 ? groundZ : bottom,
			top
		};
		const levels = (top - bottom) / levelHeightM;
		return (['body', 'block'] as const).map((role) => ({
			...houseLevels.full.surfaces.mass,
			id: JSON.stringify([space.id, id, role]),
			kind,
			drawn: false,
			levels,
			role,
			shape
		}));
	});
}

export type CityStockDetail = {
	drawables: readonly CityDrawable[];
	links: readonly Drawable[];
	triangles: number;
};

export function readCityStock(
	site: CitySite,
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: readonly CityColumn[],
	terrain: Terrain
) {
	const { levelHeightM } = site.recipe ?? riverCityRecipe;
	const columnsById = new Map(columns.map((column) => [column.planCellId, column]));
	const stock = createCityHouseStock(site, layout, holdings, columnsById);
	const { blocks, coarse } = readCityStockWindow(layout, holdings, columns);
	const coarseDrawing = coarse.flatMap((column): CityDrawable[] => {
		const shape = {
			kind: 'prism' as const,
			polygon: column.corners.map(({ position: [x, y] }) => terrain.toLocal(x, y)),
			base: Math.min(...column.corners.map(({ position }) => position[2])),
			top: columnRoof(column, layout.datumZ, levelHeightM)
		};
		return (['body', 'block'] as const).map((role) => ({
			...houseLevels.full.surfaces.mass,
			id: JSON.stringify([column.planCellId, 'district-stock', role]),
			kind: column.kind,
			drawn: false,
			levels: column.levels,
			role,
			shape
		}));
	});
	const houses = blocks.flatMap((block) => {
		const member = columnsById.get(block.memberCellIds[0]);
		if (!member) return [];
		return stock.readBlock(block).placed.map((building) => ({
			building,
			kind: member.kind,
			boxes: stockBoxes(building, member.kind, terrain, levelHeightM)
		}));
	});
	const drawables = [...coarseDrawing, ...houses.flatMap(({ boxes }) => boxes)];
	const peakHeightM = drawables.reduce(
		(height, part) => Math.max(height, part.levels * levelHeightM),
		0
	);
	const visible = new Set(houses.map(({ building }) => building.space.id));
	let snapshot: ReturnType<typeof readVerticalCity> | undefined;
	let detail: CityStockDetail | undefined;
	const readSnapshot = () =>
		(snapshot ??= readVerticalCity(site, layout, columns, stock.readBuildings()));

	function* readDetails(ground: readonly Drawable[]): Generator<void, CityStockDetail> {
		if (detail) return detail;
		const selected = readVisibleVerticalLinks(readSnapshot(), visible, urbanDetailedHouseCap);
		yield;
		const placement = {
			translation: [...terrain.toLocal(0, 0), 0] as const,
			radians: -cityWindow(site, layout.plan).bearing
		};
		const byId = new Map(houses.map((house) => [house.building.space.id, house]));
		const dressed = new Map<string, CityDrawable[]>();
		for (const entry of selected.stock) {
			const id = entry.building.space.id;
			const house = byId.get(id);
			const shell = readConnectedBuildings([entry], selected.spans, selected.openings).get(id);
			if (!house || !shell) throw new RangeError('Connected house outside the City study: ' + id);
			dressed.set(
				id,
				projectConnectedHouse(id, shell, placement).map((part) => ({
					...part,
					kind: house.kind,
					drawn: false,
					levels:
						(readStoreyElevation(house.building.space, house.building.house.storeys) -
							house.building.groundZ) /
						levelHeightM,
					role: 'body',
					shellLayer: 'connected'
				}))
			);
			yield;
		}
		const full = houses.flatMap(
			({ building, boxes }) =>
				dressed.get(building.space.id) ?? boxes.filter(({ role }) => role === 'body')
		);
		const links = projectBuildingLinks(selected.spans, terrain);
		const groundTriangles = readDrawableTriangleCount(ground);
		const baseline =
			groundTriangles + readDrawableTriangleCount(drawables.filter(({ role }) => role === 'body'));
		const connected =
			groundTriangles +
			readDrawableTriangleCount([
				...coarseDrawing.filter(({ role }) => role === 'body'),
				...full,
				...links
			]);
		const triangles = Math.max(baseline, connected);
		detail =
			triangles > urbanFrameTriangleBudget
				? { drawables, links: [], triangles: baseline }
				: {
						drawables: [
							...coarseDrawing,
							...houses.flatMap(({ building, boxes }) => {
								const shell = dressed.get(building.space.id);
								return shell
									? [
											...boxes.map((part): CityDrawable =>
												part.role === 'body' ? { ...part, shellLayer: 'solid' } : part
											),
											...shell
										]
									: boxes;
							})
						],
						links,
						triangles
					};
		return detail;
	}
	return { drawables, peakHeightM, visible, readSnapshot, readDetails };
}
