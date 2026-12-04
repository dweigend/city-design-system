import { readStoreyElevation } from '../../domain/cell-space';
import { columnRoof, type CityColumn } from '../../domain/city-volume';
import type { ParcelBlock, ParcelPlan } from '../../domain/parcels';
import {
	houseBodyCreaseRad,
	houseLevels,
	projectConnectedHouse,
	urbanDetailedHouseCap,
	urbanFrameTriangleBudget
} from '../house-projection';
import type { CityDrawable } from './drawable';
import { readCityStockWindow } from './study';
import type { projectCityTerrain } from './terrain';
import { projectBuildingLinks } from '../paths-projection';
import { readDrawableTriangleCount, type Drawable } from '../surface';
import { cityWindow, riverCityRecipe, type CityGrid, type CitySite } from '../../world/city-site';
import { createCityHouseStock, type PlacedParcelHouse } from '../../world/house-site';
import {
	readConnectedBuildings,
	readVerticalCity,
	readVisibleVerticalLinks
} from '../../world/vertical-city';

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
			creaseAngleRad: houseBodyCreaseRad,
			id: JSON.stringify([space.id, id, role]),
			kind,
			drawn: false,
			levels,
			role,
			shape
		}));
	});
}

type CityStockDetail = {
	drawables: readonly CityDrawable[];
	links: readonly Drawable[];
	triangles: number;
};

/** Projects occupied holdings with solid and connected shells within the frame budget. */
export function readCityStock(
	site: CitySite,
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: readonly CityColumn[],
	terrain: Terrain,
	ground: readonly Drawable[]
) {
	const { levelHeightM, storeysPerLevel } = site.recipe ?? riverCityRecipe;
	const columnsById = new Map(columns.map((column) => [column.planCellId, column]));
	const stock = createCityHouseStock(site, layout, holdings, columnsById);
	const groundTriangles = readDrawableTriangleCount(ground);
	const stockBudget = urbanFrameTriangleBudget - groundTriangles;
	function readExactBlock(block: ParcelBlock) {
		const member = columnsById.get(block.memberCellIds[0]);
		return member
			? stock.readBlock(block).placed.map((building) => ({
					building,
					kind: member.kind,
					boxes: stockBoxes(building, member.kind, terrain, levelHeightM)
				}))
			: [];
	}
	type ExactBlock = ReturnType<typeof readExactBlock>;
	const projected = new Map<string, { houses: ExactBlock; cost: number }>();
	function projectBlock(block: ParcelBlock) {
		const cached = projected.get(block.id);
		if (cached) return cached;
		const houses = readExactBlock(block);
		const cost = houses.reduce(
			(sum, { boxes }) =>
				sum + readDrawableTriangleCount(boxes.filter(({ role }) => role === 'body')),
			0
		);
		const drawing = { houses, cost };
		projected.set(block.id, drawing);
		return drawing;
	}
	let total = 0;
	// Keep the full occupied view while it fits. Stop measuring as soon as the study is needed.
	const fitsExact = holdings.blocks.every((block) => {
		total += projectBlock(block).cost;
		return total <= stockBudget;
	});
	const { blocks, coarse } = fitsExact
		? { blocks: holdings.blocks, coarse: [] }
		: readCityStockWindow(holdings, columns);
	let available = stockBudget;
	const coarseStock = new Map(
		(fitsExact ? [] : columns).map((column) => {
			const shape = {
				kind: 'prism' as const,
				polygon: column.corners.map(({ position: [x, y] }) => terrain.toLocal(x, y)),
				base: Math.min(...column.corners.map(({ position }) => position[2])),
				top: columnRoof(column, layout.datumZ, levelHeightM)
			};
			const boxes = (['body', 'block'] as const).map((role): CityDrawable => ({
				...houseLevels.full.surfaces.mass,
				creaseAngleRad: houseBodyCreaseRad,
				id: JSON.stringify([column.planCellId, 'district-stock', role]),
				kind: column.kind,
				drawn: false,
				levels: column.levels,
				role,
				shape
			}));
			const cost = readDrawableTriangleCount(boxes.slice(0, 1));
			if (cost > available) {
				return [
					column.planCellId,
					{
						cost: /* Exact arithmetic: a hidden fill spends no triangles. */ 0,
						boxes: boxes.map((box) => ({ ...box, fillVisible: false }))
					}
				];
			}
			available -= cost;
			return [column.planCellId, { cost, boxes }];
		})
	);
	const coarseIds = new Set(coarse.map(({ planCellId }) => planCellId));
	const houses = blocks.flatMap((block) => {
		const { houses, cost } = projectBlock(block);
		if (fitsExact) return houses;
		const coarseCost = block.memberCellIds.reduce(
			(sum, id) => sum + (coarseStock.get(id)?.cost ?? 0),
			0
		);
		if (cost - coarseCost > available) {
			for (const id of block.memberCellIds) coarseIds.add(id);
			return [];
		}
		available -= cost - coarseCost;
		return houses;
	});
	const coarseDrawing = [...coarseIds].flatMap((id) => coarseStock.get(id)?.boxes ?? []);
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

	function* readDetails(
		connectionSnapshot?: ReturnType<typeof readVerticalCity>
	): Generator<void, CityStockDetail> {
		if (!connectionSnapshot && detail) return detail;
		const selected = readVisibleVerticalLinks(
			connectionSnapshot ?? readSnapshot(),
			visible,
			urbanDetailedHouseCap
		);
		yield;
		const placement = {
			translation: /* Exact arithmetic: z stays at the terrain origin. */ [
				...terrain.toLocal(
					/* Exact arithmetic: world origin X. */ 0,
					/* Exact arithmetic: world origin Y. */ 0
				),
				0
			] as const,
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
					levels: house.building.house.storeys / storeysPerLevel,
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
		const projectedDetail =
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
		if (!connectionSnapshot) detail = projectedDetail;
		return projectedDetail;
	}
	return {
		drawables,
		peakHeightM,
		visible,
		readBuildings: stock.readBuildings,
		readSnapshot,
		readDetails
	};
}
