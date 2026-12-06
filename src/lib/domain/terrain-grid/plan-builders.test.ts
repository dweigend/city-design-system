import { expect, test } from 'bun:test';
import { distance, measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import {
	planEdges,
	readPlanCell,
	readPlanCellRef,
	TerrainGrid,
	terrainGridQuality,
	type TerrainGridOptions
} from './index';

const options = {
	seed: 1201,
	parameters: { cellSize: 5 },
	site: { origin: [0, 0], bearing: 0, length: 60, width: 48 },
	heightAt: () => 0
} as const satisfies TerrainGridOptions;

function readRings(grid: TerrainGrid) {
	const points = new Map(grid.vertices.map(({ id, position: [x, y] }) => [id, [x, y] as Vec2]));
	return grid.cells.map(({ vertexIds }) =>
		vertexIds.map((id) => required(points.get(id), 'vertex'))
	);
}

function expectPlanIncidence(grid: TerrainGrid) {
	const cells = new Map(grid.cells.map((cell) => [cell.id, cell]));
	const boundary: [string, string][] = [];
	for (const { id, vertexIds, neighbors } of grid.cells) {
		expect(neighbors).toHaveLength(vertexIds.length);
		for (const [i, from] of vertexIds.entries()) {
			const to = vertexIds[(i + 1) % vertexIds.length];
			const opposite = neighbors[i];
			if (opposite === null) {
				boundary.push([from, to]);
				continue;
			}
			const neighbor = required(cells.get(opposite), 'opposite cell');
			const side = neighbor.vertexIds.indexOf(to);
			expect(neighbor.vertexIds[(side + 1) % neighbor.vertexIds.length]).toBe(from);
			expect(neighbor.neighbors[side]).toBe(id);
		}
	}
	expect(grid.boundary).toEqual(boundary);
	expect(readRings(grid).every((ring) => measurePolygon(ring).area > 0)).toBe(true);
}

test('Townscaper keeps quality-bounded quads and varies the pairing with its seed', () => {
	const create = (seed: number) =>
		TerrainGrid.create({ ...options, seed, variant: 'townscaper-quad' });
	const grid = create(1201);
	expect(grid).toEqual(create(1201));
	expect(grid.cells.map(({ id }) => id)).not.toEqual(create(1202).cells.map(({ id }) => id));
	expect(grid.cells.length).toBeGreaterThan(10);
	expectPlanIncidence(grid);
	const angles = [];
	for (const ring of readRings(grid)) {
		expect(ring).toHaveLength(4);
		const lengths = ring.map((point, i) => distance(point, ring[(i + 1) % ring.length]));
		expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThanOrEqual(
			terrainGridQuality.maximumEdgeRatio
		);
		for (const [[x, y], i] of ring.map((point, i) => [point, i] as const)) {
			const [ax, ay] = ring[(i + 1) % ring.length];
			const [bx, by] = ring[(i + ring.length - 1) % ring.length];
			const angle = Math.atan2(
				(ax - x) * (by - y) - (ay - y) * (bx - x),
				(ax - x) * (bx - x) + (ay - y) * (by - y)
			);
			expect(angle).toBeGreaterThanOrEqual(terrainGridQuality.minimumAngle);
			angles.push(angle);
		}
	}
	// Square-target relaxation introduces angles outside the original lattice's 30° increments.
	expect(
		angles.some(
			(angle) => Math.abs(angle / (Math.PI / 6) - Math.round(angle / (Math.PI / 6))) > 0.01
		)
	).toBe(true);
});

test('Cartesian cells use independent world X/Y spacing even when the site is rotated', () => {
	const grid = TerrainGrid.create({
		...options,
		variant: 'cartesian',
		parameters: { cellSize: 5, cartesianDepthM: 8 },
		site: { ...options.site, origin: [10, 4], bearing: Math.PI / 5 }
	});
	expect(grid.cells.length).toBeGreaterThan(10);
	expectPlanIncidence(grid);
	for (const [a, b, c, d] of readRings(grid)) {
		expect(b[0] - a[0]).toBeCloseTo(5, 12);
		expect(b[1]).toBe(a[1]);
		expect(c[0]).toBe(b[0]);
		expect(c[1] - b[1]).toBeCloseTo(8, 12);
		expect(d).toEqual([a[0], c[1]]);
	}
});

const west = {
	id: 'west',
	ring: [
		[0, 0],
		[4, 0],
		[5, 3],
		[0, 3]
	]
} as const;
const east = {
	id: 'east',
	ring: [
		[4, 0],
		[8, 1],
		[5, 3]
	]
} as const;

test('caller polygons share exact vertex IDs and reversed edges in first occurrence order', () => {
	const grid = TerrainGrid.fromPolygons([west, east]);
	expect(grid).toEqual(TerrainGrid.fromPolygons([west, east]));
	expect(grid.cells.map(({ id }) => id)).toEqual(['west', 'east']);
	expect(grid.vertices).toHaveLength(5);
	expect(grid.cells.map(({ neighbors }) => neighbors)).toEqual([
		[null, 'east', null, null],
		[null, null, 'west']
	]);
	expectPlanIncidence(grid);
});

test('caller polygons accept exact positive winding when floating-point area cancels', () => {
	const ring = [
		[0, 0],
		[100000000, 99999999],
		[100000001, 100000000]
	] as const;
	expect(readRings(TerrainGrid.fromPolygons([{ id: 'thin-triangle', ring }]))).toEqual([[...ring]]);
	expect(() =>
		TerrainGrid.fromPolygons([{ id: 'thin-triangle', ring: ring.toReversed() }])
	).toThrow('counterclockwise');
});

test('caller polygons weld adjacent rectangles even when their midpoint rounds to the seam', () => {
	const grid = TerrainGrid.fromPolygons([
		{
			id: 'thin',
			ring: [
				[0.9999999999999999, 0],
				[1, 0],
				[1, 1],
				[0.9999999999999999, 1]
			]
		},
		{
			id: 'wide',
			ring: [
				[1, 0],
				[3, 0],
				[3, 1],
				[1, 1]
			]
		}
	]);
	expect(grid.vertices).toHaveLength(6);
	expect(grid.cells.map(({ neighbors }) => neighbors)).toEqual([
		[null, 'wide', null, null],
		[null, null, null, 'thin']
	]);
});

test('caller polygon vertex and edge IDs survive moving a shared corner', () => {
	const moved = [4.1, 0.1] as const;
	const before = TerrainGrid.fromPolygons([west, east]);
	const after = TerrainGrid.fromPolygons([
		{ ...west, ring: [west.ring[0], moved, west.ring[2], west.ring[3]] },
		{ ...east, ring: [moved, east.ring[1], east.ring[2]] }
	]);
	expect(after.cells).toEqual(before.cells);
	expect(after.vertices.map(({ id }) => id)).toEqual(before.vertices.map(({ id }) => id));
	expect(planEdges(after).map(({ id }) => id)).toEqual(planEdges(before).map(({ id }) => id));
	expect(after.vertices.find(({ id }) => id === before.cells[0].vertexIds[1])?.position).toEqual([
		...moved,
		0
	]);
});

test('saved polygon cell references survive vertex edits within their namespace', () => {
	const namespace = 'editable plan';
	const before = TerrainGrid.fromPolygons([west, east], namespace);
	const edited = [{ ...west, ring: [[-1, 0] as const, ...west.ring.slice(1)] }, east];
	const after = TerrainGrid.fromPolygons(edited, namespace);
	const other = TerrainGrid.fromPolygons(edited, 'another editable plan');
	const withoutNamespace = TerrainGrid.fromPolygons(edited);

	for (const [i, { id }] of before.cells.entries()) {
		const saved: unknown = JSON.parse(JSON.stringify(readPlanCellRef(before, id)));
		expect(readPlanCell(after, saved)).toEqual({ status: 'resolved', value: after.cells[i] });
		expect(readPlanCell(other, saved)).toEqual({ status: 'different-world' });
		expect(readPlanCell(withoutNamespace, saved)).toEqual({ status: 'different-world' });
	}
	const previousScope = encodeKey([
		'terrain-polygons/1',
		namespace,
		...[west, east].map(({ id, ring }) => encodeKey([id, ...ring.map(encodeKey)]))
	]);
	const legacy = { ...readPlanCellRef(before, east.id), world: previousScope };
	expect(readPlanCell(after, legacy)).toEqual({ status: 'resolved', value: after.cells[1] });
	expect(readPlanCell(other, legacy)).toEqual({ status: 'different-world' });
	const anonymous = TerrainGrid.fromPolygons([west, east]);
	expect(readPlanCell(withoutNamespace, readPlanCellRef(anonymous, east.id))).toEqual({
		status: 'different-world'
	});
});

test('caller polygons allow concave rings and corner-only contact', () => {
	const grid = TerrainGrid.fromPolygons([
		{
			id: 'elbow',
			ring: [
				[0, 0],
				[4, 0],
				[4, 2],
				[2, 2],
				[2, 4],
				[0, 4]
			]
		},
		{
			id: 'corner',
			ring: [
				[2, 4],
				[3, 5],
				[2, 5]
			]
		}
	]);
	expect(grid.vertices).toHaveLength(8);
	expect(grid.cells.every(({ neighbors }) => neighbors.every((id) => id === null))).toBe(true);
	expectPlanIncidence(grid);
});

test.each<[string, readonly Vec2[]]>([
	[
		'degenerate',
		[
			[5, 0],
			[6, 0],
			[7, 0]
		]
	],
	[
		'duplicate corner',
		[
			[4, 0],
			[8, 1],
			[5, 3],
			[4, 0]
		]
	],
	[
		'clockwise ring',
		[
			[5, 3],
			[8, 1],
			[4, 0]
		]
	],
	[
		'partial seam',
		[
			[4, 0],
			[8, 0],
			[4.5, 1.5]
		]
	],
	[
		'crossing overlap',
		[
			[3, 0],
			[7, 0],
			[7, 2],
			[3, 2]
		]
	],
	[
		'contained polygon',
		[
			[1, 1],
			[2, 1],
			[2, 2],
			[1, 2]
		]
	],
	[
		'shared-vertex containment',
		[
			[0, 0],
			[4, 0],
			[5, 3]
		]
	]
])('caller polygons reject %s', (_, ring) => {
	expect(() => TerrainGrid.fromPolygons([west, { id: 'invalid', ring }])).toThrow(RangeError);
});
