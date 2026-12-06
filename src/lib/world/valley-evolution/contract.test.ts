import { beforeAll, expect, test } from 'bun:test';
import { Valley, type Valley as ValleyData } from '../../domain/valley';
import { createValleyEvolution, type ValleyEvolutionYear } from './index';

let valley: ValleyData;
let evolution: ReturnType<typeof createValleyEvolution>;
beforeAll(() => {
	valley = Valley.create({ seed: 1201 });
	evolution = createValleyEvolution({ valley, endYear: 500 });
});

test('the anchor keeps the exact static valley geometry and samples', () => {
	const anchor: ValleyData = evolution.readYear(0);
	expect(anchor.course).toBe(valley.course);
	expect(anchor.reaches).toBe(valley.reaches);
	expect(anchor.lakes).toBe(valley.lakes);
	expect(anchor.sampleTerrain).toBe(valley.sampleTerrain);
	expect(anchor.grid).toBe(valley.grid);
});

test('arbitrary year order leaves the forecast, source, readings and strata unchanged', () => {
	const later = evolution.readYear(500);
	const sample = (state: ValleyEvolutionYear) =>
		[-1000, -500, 0, 500, 1000].flatMap((x) =>
			[-500, 0, 500].map((y) => ({
				ground: state.sampleTerrain(x, y),
				column: state.readColumn(x, y, -80, 30)
			}))
		);
	const deferred = sample(later);
	evolution.readYear(125.125);
	const rebuilt = createValleyEvolution({ valley, endYear: 500 });
	expect(rebuilt.history.intervals).toEqual(evolution.history.intervals);
	expect(rebuilt.record).toEqual(evolution.record);
	expect(sample(evolution.readYear(500))).toEqual(deferred);
	expect(later.course.xy).not.toEqual(valley.course.xy);
	expect(evolution.readReadings(500).sweptShare).toBeGreaterThan(0);
	for (const { column, ground } of deferred) {
		expect(column.length).toBe(evolution.slots.length - 1);
		expect([...column].sort((a, b) => a - b)).toEqual([...column]);
		expect(column[column.length - 1]).toBeLessThanOrEqual(ground.height);
	}
});

test('raster and perimeter reads fill caller buffers in fixed order', () => {
	const field = new Float32Array(evolution.fieldLength);
	const lowest = evolution.readField(250, field);
	expect(Number.isFinite(lowest)).toBe(true);
	const section = new Float32Array(evolution.sectionLength);
	evolution.readSection(250, section, lowest - 40, 40);
	const stride = evolution.slots.length + 1;
	for (let i = 0; i < section.length; i += stride) {
		expect(section[i]).toBeCloseTo(lowest - 40, 4);
		for (let j = 1; j < stride; j++)
			expect(section[i + j]).toBeGreaterThanOrEqual(section[i + j - 1]);
	}
});

test('a cutoff returns a lake with the sampled identity, then leaves a dry scar', () => {
	const xy = [-400, 0, 300, 0, 300, 200, 0, 200, 0, 100, -80, 160, -160, 220, -240, 280];
	const stations = Array.from({ length: xy.length / 2 }, (_, index) => ({
		xy: [xy[2 * index], xy[2 * index + 1]] as const,
		width: 90,
		depth: 2,
		water: 1,
		discharge: 30
	}));
	const fixture: ValleyData = {
		...valley,
		course: { xy, wetWidth: 90, bankfullWidth: 100, bearing: 0 },
		reaches: [{ id: 1, trunk: true, downstream: null, stations }],
		lakes: [],
		sampleTerrain: () => ({ height: 2, water: 1, bank: 160, waterKind: null, lakeId: null })
	};
	const forecast = createValleyEvolution({
		valley: fixture,
		endYear: 900,
		mobility: 0,
		window: { origin: [0, 0], bearing: 0, length: 1200, width: 800 }
	});
	const point = [260, 200] as const;
	expect(forecast.events).toEqual([{ id: 'cutoff/0', kind: 'cutoff', year: 2.5 }]);
	const cutoff = forecast.readYear(2.5);
	expect(cutoff.lakes).toHaveLength(1);
	const wet = cutoff.sampleTerrain(...point);
	expect(wet.waterKind).toBe('lake');
	expect(wet.lakeId).toBe(cutoff.lakes[0].id);
	expect(wet.height).toBeLessThan(wet.water);
	const scar = forecast.readYear(900);
	expect(scar.lakes).toHaveLength(0);
	expect(scar.sampleTerrain(...point).waterKind).toBeNull();
	expect(scar.sampleTerrain(...point).height).toBeGreaterThan(wet.height);
});

test('the inner bank joins the water surface within a centimeter across a millimeter probe', () => {
	const state = evolution.readYear(500);
	const trunk = state.reaches.find((reach) => reach.trunk);
	if (!trunk) throw new Error('Expected trunk');
	const [cx, cy] = evolution.window.origin;
	const midpoints = trunk.stations
		.slice(1)
		.map((b, i) => {
			const a = trunk.stations[i];
			const dx = b.xy[0] - a.xy[0];
			const dy = b.xy[1] - a.xy[1];
			const length = Math.sqrt(dx * dx + dy * dy);
			const x = (a.xy[0] + b.xy[0]) / 2;
			const y = (a.xy[1] + b.xy[1]) / 2;
			const half = (b.width + a.width) / 4;
			return {
				x,
				y,
				nx: -dy / length,
				ny: dx / length,
				half,
				distance: (x - cx) ** 2 + (y - cy) ** 2
			};
		})
		.sort((a, b) => a.distance - b.distance);
	const bend = midpoints.slice(0, 7);
	let comparisons = 0;
	for (const { x, y, nx, ny, half } of bend) {
		const sides = [-1, 1].map((side) => {
			const within = state.sampleTerrain(
				x + side * nx * (half - 0.001),
				y + side * ny * (half - 0.001)
			);
			const outside = state.sampleTerrain(
				x + side * nx * (half + 0.001),
				y + side * ny * (half + 0.001)
			);
			return within.waterKind === 'river' && outside.waterKind === null
				? Math.abs(within.height - outside.height)
				: Infinity;
		});
		if (Math.min(...sides) < Infinity) {
			expect(Math.min(...sides)).toBeLessThan(0.01);
			comparisons++;
		}
	}
	expect(comparisons).toBeGreaterThan(2);
});
