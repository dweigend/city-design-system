import { expect, test } from 'bun:test';
import { createPlanarTopology } from '../../core/topology';
import { readCellVolume } from '../../domain/address-space';
import { createSubgridSpace } from '../../domain/cell-space';
import { latticeVariants, type StructuralColumn } from '../../domain/city-volume';
import type { TerrainGrid } from '../../domain/terrain-grid';
import { parcels, plan, sizing } from './example';
import { createArchitectureSite, latticeChoices } from './index';

function checkSharedSeam(
	column: StructuralColumn,
	other: StructuralColumn,
	i: number,
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>
) {
	const nextIndex = (i + 1) % column.corners.length;
	const a = column.corners[i];
	const b = column.corners[nextIndex];
	expect(other.corners).toContainEqual(a);
	expect(other.corners).toContainEqual(b);
	expect(a.position[2]).toBeCloseTo(a.position[0] * 0.02 + a.position[1] * 0.01, 10);
	const next = column.neighbors[nextIndex];
	if (
		!next ||
		next === other.planCellId ||
		parcelsByPlanCell.get(next)?.[0] !== parcelsByPlanCell.get(other.planCellId)?.[0]
	)
		return false;
	const [cx, cy] = column.corners[(nextIndex + 1) % column.corners.length].position;
	const [ax, ay] = a.position;
	const [bx, by] = b.position;
	return Math.abs((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) < 1e-8;
}

function expectInsertedSeamCorner(
	columns: readonly StructuralColumn[],
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>
) {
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
			inserted = checkSharedSeam(column, other, i, parcelsByPlanCell) || inserted;
		}
	}
	// The longer side of at least one fine cell acquires an extra collinear corner.
	expect(inserted).toBe(true);
}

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
	for (const lattice of ['antiprism', 'bcc'] as const) {
		const unshared = createArchitectureSite(
			{ ...plan, variant: 'corner-quad', parcels: [west, detached] },
			lattice,
			sizing
		);
		if (!unshared.ok) throw new Error(unshared.message);
		const { space } = unshared.value;
		expect(new Set(space.cells.flatMap(({ parcels }) => parcels)).size).toBe(2);
		for (const { parcels, faces } of space.cells) {
			expect(parcels).toHaveLength(1);
			for (const { across } of faces)
				if (across !== null) expect(space.cell(across)?.parcels).toEqual(parcels);
		}
	}
});

const seamLattices = latticeChoices.filter(
	(id) => id === 'box' || !latticeVariants.some((frame) => frame === id)
);

test.each(seamLattices)('%s stitches unequal strips with interpolated ground', (lattice) => {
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
	const result = createArchitectureSite(input, lattice, sizing);
	if (!result.ok) throw new Error(result.message);
	const { columns, parcelsByPlanCell, parcels: carrierParcels, space } = result.value;
	expect(space.cells.every(({ id }) => (readCellVolume(space, id) ?? 0) > 0)).toBe(true);
	expect(
		space.cells.some(({ parcels, faces }) =>
			faces.some(({ across }) => across !== null && space.cell(across)?.parcels[0] !== parcels[0])
		)
	).toBe(true);
	if (!carrierParcels) throw new Error('Expected the carrier parcels');
	const originalRings = new Map(
		carrierParcels.flatMap((parcel) =>
			createSubgridSpace(parcel, 'frontage-strip').cells.map(({ id, quad }) => [id, quad.length])
		)
	);
	expect(
		columns.some(
			({ planCellId, corners }) => corners.length > (originalRings.get(planCellId) ?? Infinity)
		)
	).toBe(true);
	expectInsertedSeamCorner(columns, parcelsByPlanCell);
});
