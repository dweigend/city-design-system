import { describe, expect, test } from 'bun:test';
import {
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSegmentMidpointInsideSimpleRing,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import {
	readBayCells,
	readNeighbors,
	type AddressCell,
	type AddressSpace
} from '../../domain/address-space';
import {
	createCityLattice,
	createCityTaper,
	readBayFill,
	readLatticeBay,
	latticeVariants,
	solidEdgeFaults
} from '../../domain/city-volume';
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

const uRing = [
	[0, 0],
	[12, 0],
	[12, 12],
	[8, 12],
	[8, 4],
	[4, 4],
	[4, 12],
	[0, 12]
] as const;
const notch = [
	[4, 4],
	[8, 4],
	[8, 12],
	[4, 12]
] as const;

function concaveGrid(raised: boolean) {
	const grid = TerrainGrid.fromPolygons([
		{ id: 'u', ring: uRing },
		{ id: 'notch', ring: notch }
	]);
	return raised
		? {
				...grid,
				vertices: grid.vertices.map((vertex) => {
					const [x, y] = vertex.position;
					return x === 8 && y === 12 ? { ...vertex, position: [x, y, 6] as const } : vertex;
				})
			}
		: grid;
}

test('a centered concave bay keeps its hub and braces in its own parcel', () => {
	const ring = uRing;
	const result = createArchitectureSite(
		{ kind: 'carrier', grid: concaveGrid(false), levels: 2 },
		'centered',
		sizing
	);
	if (!result.ok) throw new Error(result.message);
	const { cells, nodes, edges } = result.value.lattice;
	const joints = new Map(nodes.map((node) => [node.id, node.position]));
	for (const bay of cells.filter(({ planCellId }) => planCellId === 'u')) {
		const id = `${bay.id}/center`;
		const [x, y] = required(joints.get(id), 'concave bay hub');
		const hub: Vec2 = [x, y];
		expect(isPointInsideSimpleRing(hub, ring)).toBe(true);
		expect(isPointInsideSimpleRing(hub, notch)).toBe(false);
		const braces = edges.filter(({ from, to }) => from === id || to === id);
		expect(braces.length).toBeGreaterThanOrEqual(6);
		for (const { from, to } of braces) {
			const [u, v] = required(joints.get(from === id ? to : from), 'brace corner');
			const end: Vec2 = [u, v];
			expect(isSegmentMidpointInsideSimpleRing(hub, end, ring)).toBe(true);
			for (const [i, a] of ring.entries()) {
				const b = ring[(i + 1) % ring.length];
				expect(isSegmentIntersection(hub, hub, a, b)).toBe(false);
				if ((u === a[0] && v === a[1]) || (u === b[0] && v === b[1])) continue;
				expect(isSegmentIntersection(hub, end, a, b)).toBe(false);
			}
		}
	}
});

const concaveSizing = { datumZ: 0, levelHeightM: 3 };

function readConcaveSite(raised: boolean, lattice: (typeof latticeChoices)[number]) {
	const result = createArchitectureSite(
		{ kind: 'carrier', grid: concaveGrid(raised), levels: 3 },
		lattice,
		concaveSizing
	);
	if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
	return result.value;
}

function expectInU([x, y]: Vec2, id: string) {
	const point: Vec2 = [x, y];
	const onBoundary = (ring: readonly Vec2[]) =>
		ring.some((a, i) => measurePointSegmentDistance(point, a, ring[(i + 1) % ring.length]) < 1e-8);
	if (
		(!onBoundary(uRing) && !isPointInsideSimpleRing(point, uRing)) ||
		(!onBoundary(notch) && isPointInsideSimpleRing(point, notch))
	)
		throw new Error(`${id} leaves u at (${x}, ${y})`);
}

function groundHeights(space: AddressSpace, joints: ReadonlyMap<string, Vec3>, [x, y]: Vec2) {
	return space.cells
		.filter(({ planCells }) => planCells.includes('u'))
		.flatMap(({ faces }) =>
			faces
				.filter(({ normal, across }) => across === null && normal[2] < 0)
				.flatMap(({ triangles }) =>
					triangles.flatMap((ids) => {
						const [a, b, c] = ids.map((id) => required(joints.get(id), 'ground triangle joint'));
						const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
						const [vx, vy] = [c[0] - a[0], c[1] - a[1]];
						const area = ux * vy - uy * vx;
						const u = ((x - a[0]) * vy - (y - a[1]) * vx) / area;
						const v = (ux * (y - a[1]) - uy * (x - a[0])) / area;
						return u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8
							? [a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])]
							: [];
					})
				)
		);
}

describe.each([false, true])('U-shaped carrier with raised corner %s', (raised) => {
	const ground = readConcaveSite(raised, 'box');
	const groundJoints = new Map(ground.lattice.nodes.map(({ id, position }) => [id, position]));
	const groundByPoint = new Map<string, number>();
	const groundAt = (point: Vec2) => {
		const key = point.join(',');
		const known = groundByPoint.get(key);
		if (known !== undefined) return known;
		const height = Math.min(...groundHeights(ground.space, groundJoints, point));
		groundByPoint.set(key, height);
		return height;
	};
	test.each(latticeChoices)('%s keeps its joints and members in the parcel', (variant) => {
		const { columns, lattice, space } = readConcaveSite(raised, variant);
		const uCells = space.cells.filter(({ planCells }) => planCells.includes('u'));
		expect(uCells.length).toBeGreaterThan(0);
		const owned = new Set(uCells.flatMap(({ joints }) => joints));
		const notchOnly = createCityLattice(
			columns.filter(({ planCellId }) => planCellId === 'notch'),
			0,
			variant,
			concaveSizing
		);
		const neighborNodes = new Set(notchOnly.nodes.map(({ id }) => id));
		const neighborEdges = new Set(notchOnly.edges.map(({ id }) => id));
		const points = new Map(lattice.nodes.map(({ id, position }) => [id, position]));
		const taper = latticeVariants.some((id) => id === variant)
			? createCityTaper(columns, 0, concaveSizing.levelHeightM)
			: undefined;
		for (const {
			id,
			position: [x, y, z],
			groundContact
		} of lattice.nodes) {
			if (!owned.has(id) && neighborNodes.has(id)) continue;
			expectInU([x, y], id);
			if (taper) expect(taper([x, y, z])).toEqual([0, 0]);
			if (groundContact) expect(z).toBeCloseTo(groundAt([x, y]), 7);
		}
		for (const { id, from, to } of lattice.edges) {
			if (neighborEdges.has(id)) continue;
			const [a, b] = [from, to].map((key) => required(points.get(key), 'member end'));
			expectInU([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], id);
		}
		if (variant === 'tetrahedral') {
			// A neighbor can emit the same endpoint IDs as an erroneous diagonal of u.
			const ownFrame = createCityLattice(
				columns.filter(({ planCellId }) => planCellId === 'u'),
				0,
				variant,
				concaveSizing
			);
			for (const { id, from, to } of ownFrame.edges) {
				const [a, b] = [from, to].map((key) => required(points.get(key), 'tetrahedral end'));
				expectInU([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], id);
			}
		}

		for (const { id } of lattice.cells.filter(({ planCellId }) => planCellId === 'u')) {
			for (const { from, to } of readLatticeBay(lattice, id).members) {
				const [a, b] = [from, to].map((key) => required(points.get(key), 'bay member end'));
				expectInU([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], id);
			}
		}
		if (variant === 'tree') {
			const foundation = raised ? 2 : 1;
			const foot = required(
				lattice.nodes.find(({ id }) => id === `cell/u/level/${foundation}`),
				'primary concave footing'
			);
			expect(foot.foundationFoot).toBe(true);
			expect(foot.position[2]).toBe(foundation * concaveSizing.levelHeightM);
			expect(isPointInsideSimpleRing([foot.position[0], foot.position[1]], uRing)).toBe(true);
		}

		if (raised && variant === 'centered') {
			const hub = required(
				lattice.nodes.find(({ id }) => id === 'u/ground-center'),
				'concave ground hub'
			);
			expect(hub.position[2]).toBeCloseTo(2, 10);
			expect(readLatticeBay(lattice, 'u/level/0').joints.get(hub.id)).toEqual(hub);
		}
	});
});

test.each(['box', 'tree', 'bcc'] as const)(
	'%s extends concave floors into the basement',
	(variant) => {
		const result = createArchitectureSite(
			{ kind: 'carrier', grid: concaveGrid(false), levels: 3 },
			variant,
			{ ...concaveSizing, basement: true }
		);
		if (!result.ok) throw new Error(result.message);
		const { space, lattice } = result.value;
		const nodes = new Map(lattice.nodes.map(({ id, position }) => [id, position]));
		const cells = readBayCells(space, 'u/level/-1');
		expect(cells.length).toBeGreaterThan(0);
		for (const { id, joints } of cells) {
			for (const key of joints) {
				const [x, y] = required(nodes.get(key), 'basement joint');
				expectInU([x, y], id);
			}
		}
	}
);

test('the first sloped bay uses the concave ground triangles when checking a fill', () => {
	const { lattice } = readConcaveSite(true, 'box');
	const fill = readBayFill(lattice, 'u/level/0');
	const footprint = [
		[10.5, 7.9],
		[10.7, 7.9],
		[10.7, 8.1],
		[10.5, 8.1]
	] as const;
	expect(fill(footprint, 2.4, 2.8)).toBe(true);
	expect(fill(footprint, 1.8, 2.2)).toBe(false);
});

test('the tetrahedral diagonal stays inside an almost collinear concave quad', () => {
	const ring = [
		[0, 0],
		[23.75, 23.255208333333336],
		[48, 47],
		[0, 48]
	] as const;
	expect(ring[1][0] * ring[2][1] - ring[1][1] * ring[2][0]).toBe(0);
	expect(isSegmentMidpointInsideSimpleRing(ring[0], ring[2], ring)).toBe(false);
	const grid = TerrainGrid.fromPolygons([{ id: 'quad', ring }]);
	const result = createArchitectureSite(
		{ kind: 'carrier', grid, levels: 1 },
		'tetrahedral',
		concaveSizing
	);
	if (!result.ok) throw new Error(result.message);
	const { edges, nodes } = result.value.lattice;
	const indices = new Map(
		nodes.map(({ id, position: [x, y] }) => [id, ring.findIndex(([a, b]) => a === x && b === y)])
	);
	const diagonals = edges.flatMap(({ from, to }) => {
		const a = required(indices.get(from), 'diagonal start');
		const b = required(indices.get(to), 'diagonal end');
		return Math.abs(a - b) === 2 ? [[a, b]] : [];
	});
	expect(diagonals.length).toBeGreaterThan(0);
	for (const [a, b] of diagonals)
		expect(isSegmentMidpointInsideSimpleRing(ring[a], ring[b], ring)).toBe(true);
});

test('a centered concave bay respects groundAtHub when its hub sits at the sampled center', () => {
	const ring = [
		[0, 0],
		[12, 0],
		[12, 12],
		[8, 10],
		[0, 12]
	] as const;
	const base = TerrainGrid.fromPolygons([{ id: 'pentagon', ring }]);
	const grid = {
		...base,
		cells: base.cells.map((cell) => ({ ...cell, centerHeight: 4 }))
	};
	const result = createArchitectureSite(
		{ kind: 'carrier', grid, levels: 3 },
		'centered',
		concaveSizing
	);
	if (!result.ok) throw new Error(result.message);
	const hubs = result.value.lattice.nodes.filter(
		({ id }) => id.endsWith('/center') || id.endsWith('/ground-center')
	);
	expect(hubs.length).toBeGreaterThan(0);
	for (const hub of hubs) expect(hub.position[2]).toBeGreaterThanOrEqual(4);
});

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
