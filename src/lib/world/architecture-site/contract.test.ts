import { expect, test } from 'bun:test';
import { moduleOccupancy, readGrowthCells } from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { carrier, nestedExample, sizing } from './example';
import { createArchitectureSite, latticeChoices, planGridChoices } from './index';

test('the direct registries expose fourteen plans and fourteen lattices', () => {
	expect(planGridChoices.map(({ id }) => id)).toEqual([
		'organic',
		'square',
		'hex',
		'triangle',
		'bands',
		'contour',
		'polar',
		'voronoi',
		'free-quad',
		'townscaper-quad',
		'cartesian',
		'corner-quad',
		'frontage-strip',
		'polygon-block'
	]);
	expect(latticeChoices).toHaveLength(14);
});

test('sloped terrain is present in the generated foundations', () => {
	const result = createArchitectureSite(
		{
			kind: 'carrier',
			grid: { ...carrier, variant: 'square', heightAt: (x, y) => 0.02 * x + 0.01 * y },
			levels: 3
		},
		'box',
		sizing
	);
	if (!result.ok) throw new Error(result.message);
	const { nodes } = result.value.lattice;
	expect(
		new Set(nodes.filter(({ groundContact }) => groundContact).map(({ position }) => position[2]))
			.size
	).toBeGreaterThan(2);
});

test('selection preserves carrier order and rejects unavailable parcels and rights', () => {
	const grid = TerrainGrid.create({ ...carrier, variant: 'square' });
	const [a, b, water] = grid.cells;
	const classified = {
		...grid,
		cells: grid.cells.map((cell) =>
			cell === water ? { ...cell, groundKind: 'water' as const } : cell
		)
	};
	const plan = { kind: 'nested', grid: classified, variant: 'corner-quad', levels: 1 } as const;
	const result = createArchitectureSite(
		{ ...plan, parcelIds: [b.id, a.id], sharedRights: [[a.id, b.id]] },
		'box',
		sizing
	);
	expect(result).toMatchObject({
		ok: true,
		value: { parcels: [{ id: a.id }, { id: b.id }], rights: [[a.id, b.id]] }
	});
	expect(createArchitectureSite({ ...plan, parcelIds: [] }, 'box', sizing)).toMatchObject({
		ok: false,
		code: 'empty-plan'
	});
	expect(createArchitectureSite({ ...plan, parcelIds: [water.id] }, 'box', sizing)).toMatchObject({
		ok: false,
		code: 'invalid-plan'
	});
	expect(
		createArchitectureSite(
			{ ...plan, parcelIds: [a.id], sharedRights: [[a.id, b.id]] },
			'box',
			sizing
		)
	).toMatchObject({
		ok: false,
		code: 'invalid-plan'
	});
});

test.each(['square', 'hex', 'voronoi'] as const)(
	'refined %s floors follow the sloping carrier plane',
	(variant) => {
		const heightAt = (x: number, y: number) => 4 + 0.15 * x + 0.06 * y;
		const result = createArchitectureSite(
			{
				kind: 'nested',
				grid: { ...carrier, variant, site: { ...carrier.site, length: 28, width: 24 }, heightAt },
				variant: 'corner-quad',
				levels: 2,
				options: { refinementRounds: 1 }
			},
			'box',
			{ ...sizing, datumZ: -3 }
		);
		if (!result.ok) throw new Error(result.message);
		const { columns, space } = result.value;
		expect(columns.length).toBeGreaterThan(0);
		const error = columns.flatMap(({ corners }) =>
			corners.map(({ position: [x, y, z] }) => Math.abs(z - heightAt(x, y)))
		);
		const byColumn = Map.groupBy(space.cells, ({ planCells }) => planCells[0]);
		const floors = [...byColumn.values()].flatMap((bays) => {
			const first = Math.min(...bays.map(({ level }) => level));
			return bays
				.filter(({ level }) => level === first)
				.flatMap(({ faces }) => faces.filter(({ normal }) => normal[2] < -0.5));
		});
		expect(floors.length).toBeGreaterThan(0);
		expect(floors.filter(({ dockable }) => !dockable)).toHaveLength(0);
		expect(Math.max(...error)).toBeLessThan(1e-9);
	}
);

test('an empty elevated nested site offers ground-contact cells for the first module', () => {
	const result = createArchitectureSite(
		{
			kind: 'nested',
			grid: { ...carrier, variant: 'square', heightAt: () => 9 },
			variant: 'corner-quad',
			levels: 2,
			options: { refinementRounds: 0 }
		},
		'box',
		sizing
	);
	if (!result.ok) throw new Error(result.message);
	const site = { ...result.value, rights: [] };
	const start = readGrowthCells(site, new Map());
	const ground = site.space.cells.filter(({ groundJoints }) => groundJoints.length > 0);
	expect(ground.length).toBeGreaterThan(0);
	expect(ground.every(({ level }) => level === 3)).toBe(true);
	expect(start).toEqual(ground.map(({ id }) => id));
	expect(moduleOccupancy.addCell(site, new Map(), start[0], 1).occupancy.get(start[0])).toBe('m1');
});

test('the nested example addresses two subdivided parcels within one holding', () => {
	const result = nestedExample();
	if (!result.ok) throw new Error(result.message);
	const { parcels, columns, rights } = result.value;
	if (!parcels) throw new Error('Expected the carrier parcels');
	expect(parcels).toHaveLength(2);
	expect(columns.length).toBeGreaterThan(2);
	expect(rights).toEqual([parcels.map(({ id }) => id)]);
});

test('direct carriers and nested plans reject levels outside the same cap', () => {
	for (const levels of [0, 1.5, 3]) {
		const grid = { ...carrier, variant: 'square' } as const;
		const layout = { ...sizing, maxLevels: 2 };
		expect(createArchitectureSite({ kind: 'carrier', grid, levels }, 'box', layout)).toMatchObject({
			ok: false,
			code: 'invalid-plan'
		});
		expect(
			createArchitectureSite(
				{ kind: 'nested', grid, variant: 'corner-quad', levels },
				'box',
				layout
			)
		).toMatchObject({
			ok: false,
			code: 'invalid-plan'
		});
	}
});

test('nested plans reject empty holdings and duplicate parcel IDs', () => {
	const grid = TerrainGrid.create({ ...carrier, variant: 'square' });
	const [{ id }] = grid.cells;
	const plan = { kind: 'nested', grid, variant: 'corner-quad', levels: 1 } as const;
	for (const selection of [
		{ parcelIds: [id, id] },
		{ sharedRights: [[]] },
		{ sharedRights: [[id, id]] }
	])
		expect(createArchitectureSite({ ...plan, ...selection }, 'box', sizing)).toMatchObject({
			ok: false,
			code: 'invalid-plan'
		});
});
