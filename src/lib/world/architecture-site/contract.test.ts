import { describe, expect, test } from 'bun:test';
import { createPlanarTopology } from '../../core/topology';
import { readBayCells, readNeighbors } from '../../domain/address-space';
import { solidEdgeFaults } from '../../domain/city-volume';
import { planVariants, TerrainGrid } from '../../domain/terrain-grid';
import { carrier, parcels, plan, sizing } from './example';
import { createArchitectureSite, latticeChoices, planGridChoices, type PlanInput } from './index';

const triangleKeys = (triangles: readonly (readonly string[])[]) =>
	triangles.map((triangle) => JSON.stringify(triangle.toSorted())).sort();

test('the direct registries expose eleven plans and seven lattices', () => {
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
		'corner-quad',
		'frontage-strip'
	]);
	expect(latticeChoices).toHaveLength(7);
});

describe.each(planGridChoices.map((choice) => [choice.id, choice] as const))(
	'%s plan',
	(_, choice) => {
		for (const lattice of latticeChoices) {
			test(`addresses every ${lattice} solid with closed faces and reciprocal adjacency`, () => {
				const input: PlanInput =
					choice.kind === 'carrier'
						? { kind: 'carrier', grid: { ...carrier, variant: choice.id }, levels: 3 }
						: { kind: 'subgrid', variant: choice.id, parcels };
				const result = createArchitectureSite(input, lattice, sizing);
				if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
				const { lattice: frame, columns, space } = result.value;
				expect(columns.length).toBeGreaterThan(1);
				expect(space.cells.map(({ id }) => id)).toEqual(frame.solids.map(({ id }) => id));
				expect(new Set(space.cells.map(({ id }) => id)).size).toBe(space.cells.length);
				const ground = new Set(
					frame.nodes
						.filter(({ groundContact, foundationFoot }) => groundContact || foundationFoot)
						.map(({ id }) => id)
				);
				let hasSingleFoot = false;
				let adjacent = 0;
				let crossParcel = false;
				for (const cell of space.cells) {
					expect(cell.planCells.length).toBeGreaterThan(0);
					expect(cell.parcels.length).toBeGreaterThan(0);
					if (cell.id.startsWith('edge/') && cell.parcels.length === 2) crossParcel = true;
					expect(readBayCells(space, cell.bay)).toContain(cell);
					expect(solidEdgeFaults(cell.faces.map(({ vertices }) => vertices))).toEqual({
						open: 0,
						nonManifold: 0
					});
					expect(cell.groundJoints).toEqual(cell.joints.filter((joint) => ground.has(joint)));
					hasSingleFoot ||= cell.groundJoints.length === 1;
					for (const next of readNeighbors(space, cell.id)) {
						adjacent++;
						expect(readNeighbors(space, next)).toContain(cell.id);
					}
					for (const face of cell.faces) {
						expect(face.triangles.length).toBe(face.vertices.length - 2);
						if (face.across === null) continue;
						const back = space.boundary(face.across).find(({ id }) => id === face.id);
						expect(back?.across).toBe(cell.id);
						expect(triangleKeys(back?.triangles ?? [])).toEqual(triangleKeys(face.triangles));
					}
				}
				expect(adjacent).toBeGreaterThan(0);
				if (lattice === 'tree') expect(hasSingleFoot).toBe(true);
				if (lattice === 'antiprism') expect(crossParcel).toBe(true);
			});
		}
	}
);

test('rejects uneven strips on an explicitly shared parcel edge', () => {
	const [west, east] = parcels;
	const deeper = {
		...east,
		corners: east.corners.map((corner) =>
			corner.id === 'd' ? { ...corner, position: [24, 48] as const } : corner
		)
	};
	expect(createArchitectureSite({ ...plan, parcels: [west, deeper] }, 'box', sizing)).toMatchObject(
		{
			ok: false,
			code: 'uneven-parcel-seam'
		}
	);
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

test('distorted shared edges retain both parcel addresses without merging coincident independent edges', () => {
	const distorted = parcels.map((parcel) => ({
		...parcel,
		corners: parcel.corners.map(({ id, position: [x, y] }) => ({
			id,
			position: [x + 0.175 * y + 100.00003, y + 0.184 * x] as const
		}))
	}));
	for (const variant of ['corner-quad', 'frontage-strip']) {
		const input = { ...plan, variant, parcels: distorted };
		const shared = createArchitectureSite(input, 'antiprism', sizing);
		if (!shared.ok) throw new Error(shared.message);
		expect(
			shared.value.space.cells.some(
				({ id, parcels }) => id.startsWith('edge/') && parcels.length === 2
			)
		).toBe(true);
	}
	const [west, east] = distorted;
	const detached = {
		...east,
		corners: east.corners.map((corner) => ({ ...corner, id: 'east/' + corner.id })),
		frontage: []
	};
	const unshared = createArchitectureSite(
		{ ...plan, variant: 'corner-quad', parcels: [west, detached] },
		'antiprism',
		sizing
	);
	if (!unshared.ok) throw new Error(unshared.message);
	expect(unshared.value.space.cells.every(({ parcels }) => parcels.length === 1)).toBe(true);
});

describe.each(planVariants)('%s nested carrier', (variant) => {
	const grid = TerrainGrid.create({ ...carrier, variant });
	const carrierIds = new Set(grid.cells.map(({ id }) => id));
	const carrierNeighbors = new Map(grid.cells.map(({ id, neighbors }) => [id, neighbors]));
	for (const subdivision of ['corner-quad', 'frontage-strip'] as const) {
		test.each(latticeChoices)(
			`${subdivision} / %s has closed solids across carrier seams`,
			(lattice) => {
				const result = createArchitectureSite(
					{
						kind: 'nested',
						grid,
						variant: subdivision,
						levels: 3,
						options: { refinementRounds: 0 }
					},
					lattice,
					sizing
				);
				if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
				const { columns, space, lattice: frame, parcelsByPlanCell } = result.value;
				expect(new Set(columns.map(({ planCellId }) => planCellId)).size).toBe(columns.length);
				expect(new Set([...parcelsByPlanCell.values()].flat())).toEqual(carrierIds);
				for (const ids of parcelsByPlanCell.values()) expect(ids).toHaveLength(1);
				expect(space.cells.length).toBeGreaterThan(0);
				expect(new Set(space.cells.map(({ id }) => id)).size).toBe(frame.solids.length);
				const ground = new Set(
					frame.nodes
						.filter(({ groundContact, foundationFoot }) => groundContact || foundationFoot)
						.map(({ id }) => id)
				);
				let crossParcelFace = false;
				let crossParcelSolid = false;
				let hasTreeFoot = false;
				for (const cell of space.cells) {
					const sources = new Set(cell.planCells.flatMap((id) => parcelsByPlanCell.get(id) ?? []));
					expect(new Set(cell.parcels)).toEqual(sources);
					expect(cell.parcels.length).toBeGreaterThan(0);
					crossParcelSolid ||= cell.parcels.length > 1;
					expect(solidEdgeFaults(cell.faces.map(({ vertices }) => vertices))).toEqual({
						open: 0,
						nonManifold: 0
					});
					expect(cell.groundJoints).toEqual(cell.joints.filter((joint) => ground.has(joint)));
					hasTreeFoot ||= cell.groundJoints.length === 1;
					for (const face of cell.faces) {
						if (face.across === null) continue;
						const back = space.boundary(face.across).find(({ id }) => id === face.id);
						expect(back?.across).toBe(cell.id);
						expect(triangleKeys(back?.triangles ?? [])).toEqual(triangleKeys(face.triangles));
						const next = space.cell(face.across);
						if (
							cell.parcels.length === 1 &&
							next?.parcels.length === 1 &&
							cell.parcels[0] !== next.parcels[0]
						) {
							expect(carrierNeighbors.get(cell.parcels[0])).toContain(next.parcels[0]);
							crossParcelFace = true;
						}
					}
				}
				expect(ground.size).toBeGreaterThan(0);
				if (lattice === 'tree') expect(hasTreeFoot).toBe(true);
				if (lattice === 'antiprism' || lattice === 'diagrid') expect(crossParcelSolid).toBe(true);
				else expect(crossParcelFace).toBe(true);
			}
		);
	}
});

test('unequal strip cuts stitch using shared carrier IDs and interpolated ground', () => {
	const { faces: cells, boundary } = createPlanarTopology(
		parcels.map(({ id, corners }) => ({ id, vertexIds: corners.map((corner) => corner.id) }))
	);
	const vertices = [
		...new Map(
			parcels.flatMap(({ corners }) =>
				corners.map(({ id, position: [x, y] }) => {
					const depth = id === 'd' ? 48 : y;
					return [id, { id, position: [x, depth, x * 0.02 + depth * 0.01] as const }] as const;
				})
			)
		).values()
	];
	const grid: TerrainGrid = {
		identity: { variant: 'voronoi', scope: 'sloped-pair' },
		cells,
		boundary,
		vertices
	};
	const input = { kind: 'nested', grid, variant: 'frontage-strip', levels: 3 } as const;
	const result = createArchitectureSite(input, 'box', sizing);
	if (!result.ok) throw new Error(result.message);
	const { columns, parcelsByPlanCell } = result.value;
	let inserted = false;
	const byId = new Map(columns.map((column) => [column.planCellId, column]));
	for (const column of columns) {
		for (const [i, id] of column.neighbors.entries()) {
			const other = id && byId.get(id);
			if (
				!other ||
				parcelsByPlanCell.get(column.planCellId)?.[0] ===
					parcelsByPlanCell.get(other.planCellId)?.[0]
			)
				continue;
			const a = column.corners[i];
			const b = column.corners[(i + 1) % column.corners.length];
			expect(other.corners).toContainEqual(a);
			expect(other.corners).toContainEqual(b);
			expect(a.position[2]).toBeCloseTo(a.position[0] * 0.02 + a.position[1] * 0.01, 10);
			const nextIndex = (i + 1) % column.corners.length;
			const next = column.neighbors[nextIndex];
			if (
				!next ||
				next === id ||
				parcelsByPlanCell.get(next)?.[0] !== parcelsByPlanCell.get(id)?.[0]
			)
				continue;
			const c = column.corners[(nextIndex + 1) % column.corners.length];
			const [ax, ay] = a.position;
			const [bx, by] = b.position;
			const [cx, cy] = c.position;
			inserted ||= Math.abs((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) < 1e-8;
		}
	}
	// The longer side of at least one fine cell acquires an extra collinear corner.
	expect(inserted).toBe(true);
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
