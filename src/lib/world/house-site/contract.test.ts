import { expect, test } from 'bun:test';
import { createCatalog } from '../../core/catalog';
import { required } from '../../core/invariant';
import {
	cellAreaM2,
	cellSubgridCatalog,
	createCellSpace,
	createParcelStoreySizing,
	createStoreyStack,
	readCellStoreys,
	readStoreyElevation,
	type CellSubgridGenerator
} from '../../domain/cell-space';
import {
	columnRoof,
	createCityLattice,
	levelHeight,
	readCityColumns
} from '../../domain/city-volume';
import { runGravity, createMemberGraph } from '../../domain/structure';
import { houseFigures, houseStyles } from '../../domain/house-court';
import {
	createCitySite,
	createCityVerticalRecipe,
	createParcelSpace,
	readCityDistricts,
	readCityGrid,
	readCityParcels,
	readCityParkMask
} from '../city-site';
import { example, parcelFrameExample } from './example';
import {
	createCityHouseStock,
	createParcelHouse,
	createParcelHouseObject,
	createTownHouseStudy,
	placeTownBlockHouses,
	readHouseOccupancyLoads
} from './index';

test('the parcel example stays on its common lattice base', () => {
	const placed = example();
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.id).toBe(placed.parcel.id);
	expect(placed.space.storeyCount).toBeGreaterThan(0);
	expect(houseFigures(placed.space, placed.house).builtCells).toBeGreaterThan(0);
});

test('reserves district parks and places house stock on a dry site with no shore', () => {
	const site = createCitySite(() => ({ height: 24, waterKind: null, waterClearance: Infinity }));
	const layout = readCityGrid(site, 600, 'square');
	const holdings = readCityParcels(site, layout);
	const districts = readCityDistricts(site, layout);
	const columns = new Map(
		readCityColumns(layout.grid, districts).map((column) => [column.planCellId, column])
	);

	const parkMask = readCityParkMask(holdings, site, layout.seed);
	expect(parkMask.shoreParcels).toEqual([]);
	expect(parkMask.parkParcels.length).toBeGreaterThan(0);

	const stock = createCityHouseStock(site, layout, holdings, columns);
	expect(stock.parkMask).toEqual(parkMask);
	const buildings = stock.readBuildings();
	const parkParcels = new Set(parkMask.parkParcels.map(({ id }) => id));
	expect(buildings.length).toBeGreaterThan(0);
	for (const { parcel, space } of buildings) {
		expect(parkParcels.has(parcel.id)).toBe(false);
		expect(space.storeyCount).toBeGreaterThan(0);
		expect(space.baseZ).toBeGreaterThanOrEqual(24);
	}
});

test('each Town parcel takes an addressed house, including merged halls with sub-centimeter edges', () => {
	const { blocks, parcelsByBlock, portals, columns, layout, holdings } = createTownHouseStudy();
	const halls = holdings.blocks.filter(({ plannedKind }) => plannedKind === 'hall');
	expect(halls).toContain(blocks.merged);
	for (const block of [blocks.block, ...halls]) {
		const parcels = parcelsByBlock.get(block.id) ?? [];
		expect(parcels.length).toBeGreaterThan(0);
		if (block.plannedKind === 'hall') expect(parcels).toHaveLength(1);

		for (const parcel of parcels) {
			const portal = portals.get(parcel.portalId);
			if (!portal) throw new Error('Missing Town portal');
			const placed = createParcelHouse(
				{
					parcel,
					portal,
					block,
					columns,
					datumZ: layout.datumZ,
					linearToleranceM: holdings.linearToleranceM
				},
				{ seed: 3 },
				houseStyles.memphis
			);
			if (placed.status === 'unbuildable') throw Error(placed.reason);
			const { space, house, baseLevel } = placed;
			expect(space.id).toBe(parcel.id);
			expect(house.styleId).toBe(houseStyles.memphis.id);
			expect(space.baseZ).toBe(layout.datumZ + baseLevel * levelHeight);
			expect(
				space.cells.every(({ id }) => id.startsWith(encodeURIComponent(parcel.id) + '/'))
			).toBe(true);
			expect(space.cells.reduce((sum, cell) => sum + cellAreaM2(cell), 0)).toBeCloseTo(
				parcel.areaM2
			);
			expect(
				new Set(
					space.cells.flatMap(({ sides }) =>
						sides.filter(({ frontage }) => frontage).map(({ edge }) => edge)
					)
				).size
			).toBe(1);
			expect(houseFigures(space, house).builtCells).toBeGreaterThan(0);
			expect(
				createParcelHouseObject(placed, 'full').parts.some(({ slot }) => slot === 'plot')
			).toBe(true);
		}
	}
});

test('rotating the keyed parcel ring preserves its portal, strip IDs and occupancy', () => {
	const town = createTownHouseStudy();
	const parcel = town.parcelsByBlock.get(town.blocks.block.id)?.[0];
	const site = parcel && town.readParcelSite(parcel.id);
	if (!site) throw new Error('Expected a private Town parcel');
	const shift = <T>(ring: readonly T[]) => [...ring.slice(1), ring[0]];
	const inputs = { seed: 1201, height: 14, width: 28, complexity: 0.4 };
	const original = createParcelHouse(site, inputs);
	const rotated = createParcelHouse(
		{
			...site,
			parcel: {
				...site.parcel,
				outline: shift(site.parcel.outline),
				corners: shift(site.parcel.corners)
			}
		},
		inputs
	);
	if (original.status !== 'placed' || rotated.status !== 'placed') throw Error('Expected a house');
	expect(rotated.space.cells).toEqual(original.space.cells);
	expect(rotated.house).toEqual(original.house);
});

test('uses a custom parcel subgrid and repeats recipe heights from the coarse datum', () => {
	const town = createTownHouseStudy();
	const { id } = required(town.parcelsByBlock.get(town.blocks.block.id)?.[0], 'town parcel');
	const site = required(town.readParcelSite(id), 'parcel site');
	const subgridCatalog = createCatalog<CellSubgridGenerator>({
		rows: [
			...cellSubgridCatalog.rows,
			{
				id: 'coarse-quad',
				create: (parcel) => createCellSpace(parcel, 0)
			}
		]
	});
	const levelHeightM = 15.7;
	const storeyHeightsM = [4.8, 3.2, 3.2, 4.5];
	const recipe = {
		vertical: { levelHeightM, storeyHeightsM },
		subgridId: 'coarse-quad',
		subgridCatalog
	};
	const placed = createParcelHouse({ ...site, groundAt: undefined, recipe }, { seed: 3 });
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.storeyHeightsM.slice(0, 4)).toEqual(storeyHeightsM);
	expect(placed.space.cells.every(({ id, parent }) => id === parent)).toBe(true);
	const roof = Math.min(
		...site.block.memberCellIds.map((id) =>
			columnRoof(required(site.columns.get(id), 'parcel column'), site.datumZ, levelHeightM)
		)
	);
	expect(placed.space.storeyElevationsM.at(-1)).toBeCloseTo(roof);
	expect(createParcelHouseObject(placed, 'full').parts.length).toBeGreaterThan(0);
});

function parcelAtDatumZero(levels: number) {
	const town = createTownHouseStudy();
	const { id } = required(town.parcelsByBlock.get(town.blocks.block.id)?.[0], 'town parcel');
	const site = required(town.readParcelSite(id), 'parcel site');
	const columns = new Map(
		site.block.memberCellIds.map((id) => {
			const column = required(site.columns.get(id), 'parcel column');
			return [
				id,
				{
					...column,
					groundAtHub: 0,
					levels,
					corners: column.corners.map(({ id, position: [x, y] }) => ({
						id,
						position: [x, y, 0] as const
					}))
				}
			] as const;
		})
	);
	return { ...site, columns, datumZ: 0 };
}

test('starts terrain-aware houses on the exact plane and keeps their mixed height phase', () => {
	const site = parcelAtDatumZero(2);
	const groundZ = 3 * 3.2;
	const uniform = createParcelHouse(
		{
			...site,
			groundAt: () => groundZ,
			recipe: { vertical: { storeyHeightM: 3.2, storeysPerLevel: 4 } }
		},
		{ seed: 3 }
	);
	if (uniform.status !== 'placed') throw new Error(uniform.reason);
	expect(uniform.space.baseZ).toBe(groundZ);
	expect(uniform.space.storeyElevationsM.at(-1)).toBeCloseTo(25.6);

	const mixedGroundZ = 15.7 + (4.8 + 3.2);
	const mixed = createParcelHouse(
		{
			...site,
			groundAt: () => mixedGroundZ,
			recipe: { vertical: { levelHeightM: 15.7, storeyHeightsM: [4.8, 3.2, 3.2, 4.5] } }
		},
		{ seed: 3 }
	);
	if (mixed.status !== 'placed') throw new Error(mixed.reason);
	expect(mixed.space.baseZ).toBe(mixedGroundZ);
	expect(mixed.space.storeyHeightsM).toEqual([3.2, 4.5]);
	expect(mixed.space.storeyElevationsM.at(-1)).toBeCloseTo(31.4);
});

test('clips on the emitted mixed boundary at storey eleven and keeps the same storey ref', () => {
	const site = parcelAtDatumZero(4);
	const band = [4.8, 3.2, 3.2, 4.5];
	const storeyCount = 16;
	const stack = createStoreyStack({
		baseZ: 0,
		storeyCount,
		storeyHeightsM: Array.from({ length: storeyCount }, (_, index) => band[index % band.length])
	});
	const ground = stack.storeyElevationsM[11];
	expect(ground).toBe(42.6);
	const recipe = { vertical: { storeyHeightsM: band } };
	const tallerColumns = new Map(
		[...site.columns].map(([id, column]) => [id, { ...column, levels: column.levels + 1 }])
	);
	const clip = (columns = site.columns) =>
		createParcelHouse({ ...site, columns, recipe, groundAt: () => ground }, { seed: 3 });
	const initial = createParcelHouse({ ...site, recipe, groundAt: undefined }, { seed: 3 });
	const clipped = clip();
	const extended = clip(tallerColumns);
	if (initial.status !== 'placed' || clipped.status !== 'placed' || extended.status !== 'placed')
		throw new Error('Expected three placed houses');
	expect(clipped.space.baseZ).toBe(ground);
	expect(clipped.space.datumIndex).toBe(11);
	const [surviving] = readCellStoreys(clipped.space, 'test-town');
	expect(surviving.storey).toBe(0);
	const readSurvivor = (space: typeof initial.space) =>
		readCellStoreys(space, 'test-town').find(({ key }) => key === surviving.key);
	expect(readSurvivor(initial.space)?.ref).toEqual(surviving.ref);
	expect(readSurvivor(extended.space)?.ref).toEqual(surviving.ref);
	expect(readSurvivor(initial.space)?.bottomZ).toBe(surviving.bottomZ);
});

test('keeps a boundary supplied as the sum of fractional storey heights', () => {
	const ground = 0.1 + 0.2 + 0.3;
	const placed = createParcelHouse(
		{
			...parcelAtDatumZero(2),
			recipe: { vertical: { storeyHeightsM: [0.1, 0.2, 0.3] } },
			groundAt: () => ground
		},
		{ seed: 3 }
	);
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.baseZ).toBe(ground);
	expect(placed.space.datumIndex).toBe(3);
	expect(placed.space.storeyHeightsM).toEqual([0.1, 0.2, 0.3]);
});

test('creates only the active stack at a distant datum index', () => {
	const site = parcelAtDatumZero(2);
	const floor = 700_000_000;
	const columns = new Map(
		[...site.columns].map(([id, column]) => [
			id,
			{
				...column,
				groundAtHub: floor,
				corners: column.corners.map(({ id, position: [x, y] }) => ({
					id,
					position: [x, y, floor] as const
				}))
			}
		])
	);
	const placed = createParcelHouse(
		{
			...site,
			columns,
			groundAt: () => floor,
			recipe: { vertical: { storeyHeightsM: [4.2, 2.8] } }
		},
		{ seed: 3 }
	);
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.datumIndex).toBe(200_000_000);
	expect(placed.space.storeyElevationsM).toEqual([
		floor,
		floor + 4.2,
		floor + 7,
		floor + 11.2,
		floor + 14
	]);
});

test('keeps boundary 16 of repeated fractional heights when clipped at the stack elevation', () => {
	const repeated = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 0.1 : 0.2));
	const full = createStoreyStack({ baseZ: 0, storeyCount: 16, storeyHeightsM: repeated });
	const ground = full.storeyElevationsM[16];
	const placed = createParcelHouse(
		{
			...parcelAtDatumZero(10),
			recipe: { vertical: { storeyHeightsM: [0.1, 0.2] } },
			groundAt: () => ground
		},
		{ seed: 3 }
	);
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.datumIndex).toBe(16);
});

test('keeps exact intra-cycle heights when a distant cycle lands near elevation zero', () => {
	const site = parcelAtDatumZero(2);
	const datumZ = -700_000_000;
	const placed = createParcelHouse(
		{
			...site,
			datumZ,
			groundAt: () => 0,
			recipe: { vertical: { storeyHeightsM: [4.2, 2.8] } }
		},
		{ seed: 3 }
	);
	if (placed.status !== 'placed') throw new Error(placed.reason);
	expect(placed.space.datumIndex).toBe(200_000_000);
	expect(placed.space.storeyElevationsM).toEqual([0, 4.2, 7, 11.2, 14]);
});

test('exposes a parcel cell space with valid storeys even when house occupancy is unbuildable', () => {
	const town = createTownHouseStudy();
	const unbuildable = town.holdings.parcels.find((parcel) => {
		if (parcel.publicUse) return false;
		const site = town.readParcelSite(parcel.id);
		if (!site) return false;
		const result = createParcelHouse(site, { seed: 3 });
		return result.status === 'unbuildable' && result.reason !== 'no-common-bay';
	});
	const parcel = required(unbuildable, 'unbuildable private town parcel');
	const site = required(town.readParcelSite(parcel.id), 'unbuildable parcel site');
	const house = createParcelHouse(site, { seed: 3 });
	expect(house.status).toBe('unbuildable');
	const space = createParcelSpace(site);
	expect(space).toBeDefined();
	expect(space?.cells.length).toBeGreaterThan(0);
	expect(space?.storeys.length).toBeGreaterThan(0);
});

test('uses the actual placed roof and plinth chain for two house bearings', () => {
	const frame = parcelFrameExample();
	if (frame.status === 'rejected') throw new Error(frame.reason);
	expect(frame.bearings.map(({ support }) => support.kind === 'roof' && support.hostId)).toEqual([
		'west-house',
		'west-house',
		'east-house',
		'east-house'
	]);
	expect(frame.bearings.map(({ seat }) => seat[2])).toEqual([7, 7, 7, 7]);
	expect(frame.object.slots).not.toContain('pier');
	expect(parcelFrameExample(() => -5)).toMatchObject({
		status: 'rejected',
		reason: 'no-grounded-bearing'
	});
});

test('mixed occupied storeys load the highest actual joints of their own band', () => {
	const site = parcelAtDatumZero(3);
	const vertical = { levelHeightM: 7, storeyHeightsM: [4, 3] };
	const placed = createParcelHouse(
		{ ...site, groundAt: undefined, recipe: { vertical } },
		{ seed: 3, height: 11 }
	);
	if (placed.status !== 'placed') throw new Error(placed.reason);
	const columns = [...site.columns.values()];
	const lattice = createCityLattice(columns, site.datumZ, 'box', vertical);
	const options = { weightKNM3: 0.02, linearToleranceM: site.linearToleranceM };
	const loads = readHouseOccupancyLoads(lattice, [{ columns, houses: [placed] }], options);
	const cells = new Map(placed.space.cells.map((cell) => [cell.id, cell]));
	const byElevation = new Map<number, number>();
	for (const { id, fromStorey, toStorey } of placed.house.cells) {
		const areaM2 = cellAreaM2(required(cells.get(id), 'fixture cell'));
		for (let storey = fromStorey; storey < toStorey; storey++) {
			const capZ = (Math.floor(storey / 2) + 1) * vertical.levelHeightM;
			const heightM = vertical.storeyHeightsM[storey % 2];
			byElevation.set(capZ, (byElevation.get(capZ) ?? 0) + areaM2 * heightM * options.weightKNM3);
		}
	}
	expect(byElevation.size).toBe(2);
	expect(placed.house.cells.some(({ toStorey, fromStorey }) => toStorey <= fromStorey)).toBe(true);
	const positions = new Map(lattice.nodes.map(({ position, id }) => [id, position]));
	expect(loads).toHaveLength(8);
	for (const { joint, forceKN } of loads) {
		const z = required(positions.get(joint), 'loaded fixture joint')[2];
		expect(forceKN).toBeCloseTo(required(byElevation.get(z), 'fixture band force') / 4);
	}
	const graph = createMemberGraph({
		joints: lattice.nodes.map(({ id, position, groundContact }) => ({
			id,
			position,
			support: groundContact ? 'pinned' : 'free'
		})),
		members: lattice.edges.map(({ id, from, to }) => ({
			id,
			from,
			to,
			role: 'column',
			section: 'light'
		}))
	});
	const gravity = runGravity(graph, loads);
	expect(gravity.reactedKN).toBeCloseTo([...byElevation.values()].reduce((a, b) => a + b, 0));
	expect(readHouseOccupancyLoads(lattice, [{ columns, houses: [] }], options)).toEqual([]);
});

test('cropping a merged house keeps only the occupied load share of the selected column', () => {
	const town = createTownHouseStudy();
	const block = town.blocks.merged;
	const { placed } = placeTownBlockHouses(town, block, { seed: 3 }, houseStyles.neutral);
	expect(placed).toHaveLength(1);
	const columns = block.memberCellIds.map((id) => required(town.columns.get(id), 'hall column'));
	const options = { weightKNM3: 0.02, linearToleranceM: town.holdings.linearToleranceM };
	const force = (selection: typeof columns) => {
		const lattice = createCityLattice(selection, town.layout.datumZ, 'box', town.site.recipe);
		return readHouseOccupancyLoads(lattice, [{ columns, houses: placed }], options).reduce(
			(sum, { forceKN }) => sum + forceKN,
			0
		);
	};
	const [house] = placed;
	const cells = new Map(house.space.cells.map((cell) => [cell.id, cell]));
	const weightKN = house.house.cells.reduce((sum, { id, fromStorey, toStorey }) => {
		if (fromStorey >= toStorey) return sum;
		const heightM =
			readStoreyElevation(house.space, toStorey) - readStoreyElevation(house.space, fromStorey);
		return sum + cellAreaM2(required(cells.get(id), 'hall cell')) * heightM * options.weightKNM3;
	}, 0);
	const shares = columns.map((column) => force([column]));
	expect(shares.every((share) => share > 0 && share < weightKN)).toBe(true);
	expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(weightKN);
	expect(force(columns)).toBeCloseTo(weightKN);
});

test('uniform and mixed stacks cannot place a partial band inside terrain', () => {
	const site = parcelAtDatumZero(1);
	for (const [groundZ, vertical] of [
		[6, { storeyHeightM: 3.5, storeysPerLevel: 2 }],
		[5, { levelHeightM: 7, storeyHeightsM: [4.2, 2.8] }]
	] as const) {
		expect(createParcelStoreySizing(createCityVerticalRecipe(vertical), 0, 0, 1, groundZ)).toEqual({
			status: 'empty',
			reason: 'no-full-storey',
			storeyCount: 0,
			lowerZ: groundZ,
			upperZ: 7
		});
		const flooded = { ...site, groundAt: () => groundZ, recipe: { vertical } };
		expect(createParcelSpace(flooded)).toBeUndefined();
		expect(createParcelHouse(flooded, { seed: 3 })).toMatchObject({
			status: 'unbuildable',
			reason: 'no-full-storey'
		});
	}
});

test('complete bands respect profile levels and a negative datum index', () => {
	const vertical = createCityVerticalRecipe({ levelHeightM: 7, storeyHeightsM: [4.2, 2.8] });
	for (const [levels, count] of [
		[1, 2],
		[3, 6],
		[10, 20]
	] as const) {
		const sizing = createParcelStoreySizing(vertical, 0, -1, levels - 1, -7);
		expect(sizing).toMatchObject({
			status: 'sized',
			datumIndex: -2,
			storeyCount: count,
			baseZ: -7
		});
	}
	const sizing = createParcelStoreySizing(vertical, 0, -1, 0, -2.8);
	expect(sizing).toMatchObject({ status: 'sized', datumIndex: -1, storeyCount: 1 });
});
