import { describe, expect, test } from 'bun:test';
import {
	distance,
	isPointInsideSimpleRing,
	isSimpleRing,
	measurePointSegmentDistance,
	measurePolygon,
	type Vec2
} from '../geometry';
import { Random } from '../random';
import {
	createSpectreTiling,
	createWangTileGrid,
	drawPowerSamples,
	type SamplingWeight,
	type SpectreEdge
} from './index';

const rectangle = (x: number, y: number, width: number, height: number): Vec2[] => [
	[x, y],
	[x + width, y],
	[x + width, y + height],
	[x, y + height]
];

describe('drawPowerSamples', () => {
	test('preserves weights, boundary clearances, and RNG continuation when cells are enabled', () => {
		const outline = rectangle(0, 0, 15, 12);
		outline.splice(3, 1, [8, 12], [8, 8], [0, 8]);
		const hole = rectangle(3, 2, 3, 4);
		const weights: SamplingWeight[] = [
			{ radius: 0.6 },
			{ radius: 1.1 },
			{ radius: 0.4, clearance: 1.2 },
			{ radius: 0 },
			{ radius: 0.8 }
		];
		const rng = Random.create({ seed: 39 });
		const replay = rng.copy();
		const result = drawPowerSamples({ outline, holes: [hole] }, weights, rng, {
			includeCells: true
		});
		const plain = drawPowerSamples({ outline, holes: [hole] }, weights, replay);
		expect(result.report.placedCount).toBe(weights.length);
		expect(result.points).toEqual(plain.points);
		expect(result.report).toEqual(plain.report);
		expect(rng.state).toEqual(replay.state);
		for (const { at, weightIndex } of result.points) {
			const { radius, clearance = radius } = weights[weightIndex];
			expect(isPointInsideSimpleRing(at, hole)).toBe(false);
			const clearanceAt = (ring: readonly Vec2[]) =>
				Math.min(
					...ring.map((point, i) =>
						measurePointSegmentDistance(at, point, ring[(i + 1) % ring.length])
					)
				);
			expect(Math.min(clearanceAt(outline), clearanceAt(hole))).toBeGreaterThanOrEqual(clearance);
			for (const other of result.points.slice(0, weightIndex))
				expect(distance(at, other.at)).toBeGreaterThanOrEqual(
					radius + weights[other.weightIndex].radius
				);
		}
		const cells = result.cells;
		if (!cells) throw new Error('Expected Laguerre cells');
		const area = cells
			.flatMap(({ fragments }) => fragments)
			.reduce((total, ring) => total + measurePolygon(ring).area, 0);
		expect(area).toBeCloseTo(measurePolygon(outline).area - measurePolygon(hole).area, 10);
		const power = (point: Vec2, i: number) =>
			distance(point, result.points[i].at) ** 2 - weights[i].radius ** 2;
		for (const { fragments, weightIndex } of cells) {
			for (const vertex of fragments.flat()) {
				const nearest = Math.min(...result.points.map((site) => power(vertex, site.weightIndex)));
				expect(power(vertex, weightIndex)).toBeCloseTo(nearest, 9);
			}
		}
	});

	test('reports certified failure separately from exhausted search, without dropping feasible partial placements', () => {
		const square = { outline: rectangle(0, 0, 4, 4) };
		const oversized = drawPowerSamples(square, [{ radius: 3 }, { radius: 0.2 }], Random.create());
		expect(oversized.report).toMatchObject({
			placedCount: 1,
			targetCount: 2,
			impossible: true,
			unplacedReason: 'clearance-exceeds-extent',
			unplacedWeightIndices: [0]
		});
		const overcrowded = drawPowerSamples(
			square,
			Array.from({ length: 6 }, () => ({ radius: 1 })),
			Random.create()
		);
		expect(overcrowded.report).toMatchObject({
			impossible: true,
			unplacedReason: 'disk-area-exceeds-polygon'
		});
		const limited = drawPowerSamples(
			{ ...square, holes: [rectangle(0.1, 0.1, 3.8, 3.8)] },
			[{ radius: 0 }],
			Random.create({ seed: 2 }),
			{ candidateCount: 1 }
		);
		expect(limited.report).toMatchObject({
			placedCount: 0,
			targetCount: 1,
			impossible: false,
			unplacedReason: 'search-exhausted',
			rejections: { hole: 1 }
		});
	});
});

describe('createWangTileGrid', () => {
	test('replays a stochastic, edge-compatible grid without changing the tile set', () => {
		const tiles = Array.from({ length: 16 }, (_, bits) => ({
			north: String(bits & 1),
			east: String((bits >> 1) & 1),
			south: String((bits >> 2) & 1),
			west: String((bits >> 3) & 1)
		}));
		const rng = Random.create({ seed: 8 });
		const replay = rng.copy();
		const rows = createWangTileGrid(8, 6, tiles, rng);
		expect(rows).toEqual(createWangTileGrid(8, 6, tiles, replay));
		if (!rows) throw new Error('Expected a Wang grid');
		expect(rng.state).toEqual(replay.state);
		expect(rows).toHaveLength(6);
		for (const [y, row] of rows.entries()) {
			for (const [x, tile] of row.entries()) {
				if (x) expect(tile.west).toBe(row[x - 1].east);
				if (y) expect(tile.north).toBe(rows[y - 1][x].south);
			}
		}
	});

	test('backtracks dead ends and reports an unsatisfiable tile set', () => {
		const deadEnd = { north: 'x', west: 'x', south: 'x', east: 'y' };
		const repeat = { north: 'x', west: 'x', south: 'x', east: 'x' };
		const rng = Random.create({ seed: 7 });
		expect(createWangTileGrid(2, 1, [deadEnd, repeat], rng)).toEqual([[repeat, deadEnd]]);
		expect(createWangTileGrid(2, 1, [deadEnd], rng)).toBeNull();
		expect(createWangTileGrid(0, 2, [], rng)).toEqual([[], []]);
		expect(() => createWangTileGrid(-1, 2, [], rng)).toThrow(RangeError);
	});
});

function readCurve({ start, controlA, controlB, end }: SpectreEdge, t: number): Vec2 {
	const s = 1 - t;
	const at = (i: number) =>
		s ** 3 * start[i] +
		3 * s ** 2 * t * controlA[i] +
		3 * s * t ** 2 * controlB[i] +
		t ** 3 * end[i];
	return [at(0), at(1)];
}

describe('createSpectreTiling', () => {
	test('covers a translated rectangle with congruent, positive-orientation tiles and exact shared curves', () => {
		const bounds = { min: [21, -32], max: [42, -16] } as const;
		const scale = 1.25;
		const tiles = createSpectreTiling(bounds, scale);
		expect(tiles).toEqual(createSpectreTiling(bounds, scale));
		const openEdges = new Map<string, SpectreEdge>();
		let paired = 0;
		const { vertices: template, rotation: reference, translation: origin } = tiles[0];
		for (const { vertices, translation, rotation, edges } of tiles) {
			expect(isSimpleRing(vertices) && measurePolygon(vertices).area > 0).toBe(true);
			const c = Math.cos(rotation - reference);
			const s = Math.sin(rotation - reference);
			for (const [i, edge] of edges.entries()) {
				const u = template[i][0] - origin[0];
				const v = template[i][1] - origin[1];
				expect(edge.start[0]).toBeCloseTo(translation[0] + c * u - s * v, 10);
				expect(edge.start[1]).toBeCloseTo(translation[1] + s * u + c * v, 10);
				expect(distance(edge.start, edge.end)).toBeCloseTo(scale, 10);
				const key = edge.start.join(',') + '/' + edge.end.join(',');
				const reverse = edge.end.join(',') + '/' + edge.start.join(',');
				const other = openEdges.get(reverse);
				if (other) {
					expect(edge.controlA).toEqual(other.controlB);
					expect(edge.controlB).toEqual(other.controlA);
					openEdges.delete(reverse);
					paired++;
				} else {
					openEdges.set(key, edge);
				}
			}
		}
		expect(paired).toBeGreaterThan(tiles.length);
		const t = [0, 0.25, 0.5, 0.75];
		const outlines = tiles.map(({ edges }) =>
			edges.flatMap((edge) => t.map((u) => readCurve(edge, u)))
		);
		for (let x = bounds.min[0] + 0.17; x < bounds.max[0]; x += 0.6) {
			for (let y = bounds.min[1] + 0.19; y < bounds.max[1]; y += 0.6) {
				expect(outlines.filter((ring) => isPointInsideSimpleRing([x, y], ring))).toHaveLength(1);
			}
		}
	});

	test('rejects scale, bounds and insufficient substitution depth explicitly', () => {
		const bounds = { min: [0, 0], max: [20, 20] } as const;
		expect(() => createSpectreTiling(bounds, 1, { maxDepth: 0 })).toThrow(/cannot cover/);
		expect(() => createSpectreTiling(bounds, 0)).toThrow(/scale/);
		expect(() => createSpectreTiling({ min: bounds.max, max: bounds.min }, 1)).toThrow(/bounds/);
	});
});
