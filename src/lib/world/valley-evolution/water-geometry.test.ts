import { isSimpleRing, measurePolygon, type Vec2 } from '../../core/geometry';
import { beforeAll, expect, test } from 'bun:test';
import { Valley, type Valley as ValleyData } from '../../domain/valley';
import { createValleyEvolution } from './index';
import { oxbowFixture } from './cutoff-fixture.evidence';

let valley: ValleyData;
let evolution: ReturnType<typeof createValleyEvolution>;
beforeAll(() => {
	valley = Valley.create({ seed: 1201 });
	evolution = createValleyEvolution({ valley, endYear: 500 });
});

test('the year-500 ground grid classifies every channel cell by the year-500 signed bank', () => {
	const state = evolution.readYear(500);
	const {
		origin: [west, north],
		side,
		cellSize,
		bands
	} = state.grid;
	const wetBand = state.bands.indexOf('channel');
	let mismatches = 0;
	for (let i = 0; i < bands.length; i++) {
		const { bank } = state.sampleTerrain(
			west + (i % side) * cellSize,
			north - Math.floor(i / side) * cellSize
		);
		if ((bands[i] === wetBand) !== bank < 0) mismatches++;
	}
	expect(mismatches).toBe(0);
	expect(bands).not.toEqual(valley.grid.bands);
});

test('the year-500 sampler and field measure both sides of the migrated outer bank', () => {
	const state = evolution.readYear(500);
	const trunk = state.reaches.find((reach) => reach.trunk);
	if (!trunk) throw new Error('Expected trunk');
	// This bend's outer bank has advanced 46 m into previously unswept ground.
	const a = trunk.stations[80];
	const b = trunk.stations[81];
	const dx = b.xy[0] - a.xy[0];
	const dy = b.xy[1] - a.xy[1];
	const length = Math.hypot(dx, dy);
	const nx = dy / length;
	const ny = -dx / length;
	const width = (a.width + b.width) / 4;
	const x = (a.xy[0] + b.xy[0]) / 2;
	const y = (a.xy[1] + b.xy[1]) / 2;
	const point = (distance: number): Vec2 => [
		x + nx * (width + distance),
		y + ny * (width + distance)
	];
	expect(state.sampleTerrain(...point(1)).bank).toBeCloseTo(1, 5);
	expect(state.sampleTerrain(...point(-1)).bank).toBeCloseTo(-1, 5);

	const out = new Float32Array(evolution.fieldLength);
	evolution.readField(500, out);
	const {
		origin: [cx, cy],
		bearing,
		length: windowLength,
		width: windowWidth
	} = evolution.window;
	const cell = 20;
	const columns = windowLength / cell + 1;
	const rows = windowWidth / cell + 1;
	const u = Math.cos(bearing);
	const v = Math.sin(bearing);
	let dry = 0;
	let wet = 0;
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < columns; col++) {
			const along = col * cell - windowLength / 2;
			const across = row * cell - windowWidth / 2;
			const px = cx + u * along - v * across - a.xy[0];
			const py = cy + v * along + u * across - a.xy[1];
			const fraction = (px * dx + py * dy) / (length * length);
			if (fraction < 0.4 || fraction > 0.6) continue;
			const expected = nx * px + ny * py - (a.width + fraction * (b.width - a.width)) / 2;
			if (Math.abs(expected) > 25) continue;
			const measured = out[(row * columns + col) * 4 + 3];
			expect(measured).toBeCloseTo(expected, 3);
			if (expected > 0) dry++;
			else wet++;
		}
	}
	expect(dry).toBeGreaterThan(0);
	expect(wet).toBeGreaterThan(0);
});

function edgeKey(a: Vec2, b: Vec2) {
	return [a.join(','), b.join(',')].sort().join('/');
}

test('oxbow shoreline rings contain each exposed mesh edge exactly once', () => {
	const [lake] = oxbowFixture(valley, 25).readYear(2.5).lakes;
	if (!lake) throw new Error('Expected a cutoff lake');
	const meshEdges = new Map<string, number>();
	for (let i = 0; i < lake.indices.length; i += 3) {
		const [a, b, c] = lake.indices.slice(i, i + 3).map((vertex) => lake.vertices[vertex]);
		for (const edge of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)])
			meshEdges.set(edge, (meshEdges.get(edge) ?? 0) + 1);
	}

	const shoreline = new Set<string>();
	for (const ring of lake.rings) {
		expect(ring[0]).toEqual(ring[ring.length - 1]);
		expect(isSimpleRing(ring.slice(0, -1))).toBe(true);
		for (let i = 1; i < ring.length; i++) {
			const key = edgeKey(ring[i - 1], ring[i]);
			expect(shoreline.has(key)).toBe(false);
			shoreline.add(key);
		}
	}
	expect(shoreline).toEqual(
		new Set([...meshEdges].filter(([, count]) => count === 1).map(([edge]) => edge))
	);
	expect(lake.rings.reduce((area, ring) => area + measurePolygon(ring).area, 0)).toBeCloseTo(
		lake.area
	);
});
