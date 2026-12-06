import { describe, expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import {
	readBayCells,
	readNeighbors,
	type AddressCell,
	type AddressSpace
} from '../../domain/address-space';
import { latticeVariants, solidEdgeFaults } from '../../domain/city-volume';
import { planVariants, TerrainGrid } from '../../domain/terrain-grid';
import { carrier, nestedCarrier, parcels, sizing } from './example';
import {
	createArchitectureSite,
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ArchitectureSite,
	type PlanInput
} from './index';

const triangleKeys = (triangles: readonly (readonly string[])[]) =>
	triangles.map((triangle) => JSON.stringify(triangle.toSorted())).sort();

function readGround({ lattice }: ArchitectureSite) {
	return new Set(
		lattice.nodes
			.filter(({ groundContact, foundationFoot }) => groundContact || foundationFoot)
			.map(({ id }) => id)
	);
}

function expectClosed(cell: AddressCell, ground: ReadonlySet<string>) {
	expect(cell.parcels.length).toBeGreaterThan(0);
	expect(solidEdgeFaults(cell.faces.map(({ vertices }) => vertices))).toEqual({
		open: 0,
		nonManifold: 0
	});
	expect(cell.groundJoints).toEqual(cell.joints.filter((joint) => ground.has(joint)));
}

function expectReciprocalFace(
	space: AddressSpace,
	cell: AddressCell,
	face: AddressCell['faces'][number]
) {
	const back =
		face.across === null ? undefined : space.boundary(face.across).find(({ id }) => id === face.id);
	expect(back?.across).toBe(cell.id);
	expect(triangleKeys(back?.triangles ?? [])).toEqual(triangleKeys(face.triangles));
}

function checkDirectCells(site: ArchitectureSite) {
	const { space, lattice, columns } = site;
	expect(columns.length).toBeGreaterThan(1);
	expect(space.cells.map(({ id }) => id)).toEqual(lattice.solids.map(({ id }) => id));
	expect(new Set(space.cells.map(({ id }) => id)).size).toBe(space.cells.length);
	const ground = readGround(site);
	let adjacent = 0;
	for (const cell of space.cells) {
		expect(cell.planCells.length).toBeGreaterThan(0);
		expect(readBayCells(space, cell.bay)).toContain(cell);
		expectClosed(cell, ground);
		for (const next of readNeighbors(space, cell.id)) {
			adjacent++;
			expect(readNeighbors(space, next)).toContain(cell.id);
		}
		for (const face of cell.faces) {
			expect(face.triangles.length).toBe(face.vertices.length - 2);
			if (face.across !== null) expectReciprocalFace(space, cell, face);
		}
	}
	expect(adjacent).toBeGreaterThan(0);
}

function readDirectPlan(choice: (typeof planGridChoices)[number]): PlanInput {
	switch (choice.kind) {
		case 'carrier':
			return {
				kind: 'carrier',
				grid: {
					...carrier,
					variant: choice.id,
					parameters: { cellSize: 5, ...(choice.id === 'cartesian' && { cartesianDepthM: 8 }) }
				},
				levels: 3
			};
		case 'subgrid':
			return { kind: 'subgrid', variant: choice.id, parcels };
		case 'polygons':
			return {
				kind: 'carrier',
				grid: TerrainGrid.fromPolygons(
					parcels.map(({ id, corners }) => ({ id, ring: corners.map(({ position }) => position) }))
				),
				levels: 3
			};
	}
}

describe.each(planGridChoices.map((choice) => [choice.id, choice] as const))(
	'%s plan',
	(_, choice) => {
		for (const lattice of latticeVariants) {
			test(`addresses every ${lattice} solid with closed faces and reciprocal adjacency`, () => {
				const result = createArchitectureSite(readDirectPlan(choice), lattice, sizing);
				if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
				checkDirectCells(result.value);
				const { cells } = result.value.space;
				if (lattice === 'tree')
					expect(cells.some(({ groundJoints }) => groundJoints.length === 1)).toBe(true);
				if (lattice === 'antiprism')
					expect(
						cells.some(({ id, parcels }) => id.startsWith('edge/') && parcels.length === 2)
					).toBe(true);
			});
		}
	}
);

const newPlans = planGridChoices.filter(({ id }) =>
	['townscaper-quad', 'cartesian', 'polygon-block'].includes(id)
);
const spatialLattices = latticeChoices.filter(
	(id) => !latticeVariants.some((variant) => variant === id)
);

describe.each(newPlans.map((choice) => [choice.id, choice] as const))(
	'%s spatial plan',
	(_, choice) => {
		const input = readDirectPlan(choice);
		if (input.kind !== 'carrier') throw new Error('Expected a direct carrier plan');
		const grid = 'identity' in input.grid ? input.grid : TerrainGrid.create(input.grid);
		const first = required(
			grid.cells.find(({ neighbors }) => neighbors.some((id) => id !== null)),
			'plan cell with a shared edge'
		);
		const second = required(
			first.neighbors.find((id) => id !== null),
			'adjacent plan cell'
		);
		const pair = TerrainGrid.select(grid, [first.id, second]);
		test.each(spatialLattices)('%s addresses a pair across a plan seam', (lattice) => {
			const result = createArchitectureSite(
				{ kind: 'carrier', grid: pair, levels: 2 },
				lattice,
				sizing
			);
			if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
			checkDirectCells(result.value);
		});
	}
);

function expectNestedColumns(site: ArchitectureSite, grid: TerrainGrid) {
	const { columns, space, lattice, parcelsByPlanCell } = site;
	const carrierIds = new Set(grid.cells.map(({ id }) => id));
	const carrierCorners = new Set(grid.vertices.map(({ id }) => encodeKey(['parcel-corner', id])));
	expect(columns.length).toBeGreaterThan(carrierIds.size);
	const hasSharedCut = columns.some(({ corners, neighbors, planCellId }) =>
		neighbors.some(
			(neighbor, i) =>
				neighbor !== null &&
				parcelsByPlanCell.get(neighbor)?.[0] !== parcelsByPlanCell.get(planCellId)?.[0] &&
				!carrierCorners.has(corners[i].id)
		)
	);
	expect(hasSharedCut).toBe(true);
	expect(new Set(columns.map(({ planCellId }) => planCellId)).size).toBe(columns.length);
	expect(new Set([...parcelsByPlanCell.values()].flat())).toEqual(carrierIds);
	for (const ids of parcelsByPlanCell.values()) expect(ids).toHaveLength(1);
	expect(space.cells.length).toBeGreaterThan(0);
	expect(new Set(space.cells.map(({ id }) => id)).size).toBe(lattice.solids.length);
}

function checkCrossParcelFace(
	a: AddressCell,
	b: AddressCell | undefined,
	neighbors: ReadonlyMap<string, readonly (string | null)[]>
) {
	if (a.parcels.length !== 1 || b?.parcels.length !== 1 || a.parcels[0] === b.parcels[0])
		return false;
	expect(neighbors.get(a.parcels[0])).toContain(b.parcels[0]);
	return true;
}

function checkNestedCells(site: ArchitectureSite, grid: TerrainGrid) {
	const { space, parcelsByPlanCell } = site;
	const carrierNeighbors = new Map(grid.cells.map(({ id, neighbors }) => [id, neighbors]));
	const ground = readGround(site);
	expect(ground.size).toBeGreaterThan(0);
	let crossParcelFace = false;
	for (const cell of space.cells) {
		const sources = new Set(cell.planCells.flatMap((id) => parcelsByPlanCell.get(id) ?? []));
		expect(new Set(cell.parcels)).toEqual(sources);
		expectClosed(cell, ground);
		for (const face of cell.faces) {
			if (face.across === null) continue;
			expectReciprocalFace(space, cell, face);
			crossParcelFace =
				checkCrossParcelFace(cell, space.cell(face.across), carrierNeighbors) || crossParcelFace;
		}
	}
	return crossParcelFace;
}

describe.each(planVariants)('%s nested carrier', (variant) => {
	const grid = TerrainGrid.create({ ...nestedCarrier, variant });
	for (const subdivision of parcelSubdivisionChoices) {
		test.each(latticeVariants)(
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
				expectNestedColumns(result.value, grid);
				const crossParcelFace = checkNestedCells(result.value, grid);
				const { cells } = result.value.space;
				if (lattice === 'tree')
					expect(cells.some(({ groundJoints }) => groundJoints.length === 1)).toBe(true);
				if (lattice === 'antiprism' || lattice === 'diagrid')
					expect(cells.some(({ parcels }) => parcels.length > 1)).toBe(true);
				else expect(crossParcelFace).toBe(true);
			}
		);
	}
});
