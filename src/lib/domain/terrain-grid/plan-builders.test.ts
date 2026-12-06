import { expect, test } from 'bun:test';
import { distance, measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { TerrainGrid, terrainGridQuality, type TerrainGridOptions } from './index';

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
