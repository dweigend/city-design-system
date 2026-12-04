import { describe, expect, test } from 'bun:test';
import { readBayCells, readNeighbours } from '../../domain/address-space';
import { solidEdgeFaults } from '../../domain/city-volume';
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
					for (const next of readNeighbours(space, cell.id)) {
						adjacent++;
						expect(readNeighbours(space, next)).toContain(cell.id);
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
