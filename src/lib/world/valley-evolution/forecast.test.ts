import { expect, test } from 'bun:test';
import type { Vec2 } from '../../core/geometry';
import {
	Valley,
	surveyValley,
	type DrainageLake,
	type Valley as ValleyData
} from '../../domain/valley';
import { createValleyEvolution } from './index';
import { oxbowFixture } from './cutoff-fixture.evidence';

test('a narrow reach only records departures after the surveyed cell has been wet', () => {
	const valley = Valley.create({ seed: 1201, wetWidth: 20 });
	const forecast = createValleyEvolution({ valley, endYear: 500 });
	const { offsets, leaveYear, grid } = forecast.record;
	const {
		columns,
		origin: [x, y],
		bearing,
		cell
	} = grid;
	const u = Math.cos(bearing);
	const v = Math.sin(bearing);
	const points = Array.from({ length: offsets.length - 1 }, (_, i) => i)
		.filter((i) => offsets[i + 1] > offsets[i])
		.map((index) => {
			const along = (index % columns) * cell;
			const across = Math.floor(index / columns) * cell;
			return {
				position: [x + u * along - v * across, y + v * along + u * across] as const,
				first: offsets[index],
				last: offsets[index + 1],
				wetYears: [] as number[]
			};
		});
	expect(points.length).toBeGreaterThan(50);
	for (let year = 0; year <= 500; year += forecast.history.stepYears) {
		const state = forecast.readYear(year);
		for (const point of points)
			if (state.sampleTerrain(...point.position).bank < 0) point.wetYears.push(year);
	}
	const phantom: number[] = [];
	for (const point of points) {
		let from = -Infinity;
		for (let i = point.first; i < point.last; i++) {
			const to = leaveYear[i];
			if (!point.wetYears.some((year) => year > from && year <= to)) phantom.push(i);
			from = to;
		}
	}
	expect(phantom).toEqual([]);
});

test('the first oxbow has a surveyable positive lake ID and the measured cell area', () => {
	const valley = Valley.create({ seed: 1201 });
	const state = oxbowFixture(valley, 25).readYear(2.5);
	expect(state.lakes[0].id).toBe(1);
	expect(state.lakes[0].area).toBe(78400);
	const survey = surveyValley(state, { sideM: 1200, spacingM: 10, gentleSlopeLimit: 0.2 });
	expect(survey.lakeArea).toBe(state.lakes[0].area);
});

test('the stationary forecast preserves the exact anchor surface immediately after year zero', () => {
	const valley = Valley.create({ seed: 1201 });
	const forecast = createValleyEvolution({ valley, endYear: 25, mobility: 0 });
	const start = forecast.readYear(0);
	const after = forecast.readYear(0.000001);
	expect(after.course).toBe(start.course);
	expect(after.grid).toBe(start.grid);
	expect(forecast.record.leaveYear).toHaveLength(0);
	for (const [x, y] of [
		[-60, 430],
		[0, 400],
		[80, 550],
		[100, 0]
	])
		expect(after.sampleTerrain(x, y)).toEqual(start.sampleTerrain(x, y));
});

function islandFixture(length: number): ValleyData {
	const base = Valley.create({ seed: 1201 });
	const xy = [-length, 0, length, 0];
	const stations = [-length, length].map((x) => ({
		xy: [x, 0] as const,
		width: 20,
		water: 1,
		depth: 1,
		discharge: 2
	}));
	const outer: Vec2[] = [
		[-500, -500],
		[500, -500],
		[500, 500],
		[-500, 500]
	];
	const hole: Vec2[] = [
		[-300, -300],
		[-300, 300],
		[300, 300],
		[300, -300]
	];
	const lake: DrainageLake = {
		id: -1,
		area: 640000,
		level: 1,
		depth: 1,
		outlet: [500, 0],
		sillElevation: 1,
		downstream: null,
		rings: [outer, hole],
		vertices: [],
		indices: []
	};
	return {
		...base,
		course: { xy, wetWidth: 20, bankfullWidth: 22, bearing: 0 },
		reaches: [{ id: 1, trunk: true, downstream: null, stations }],
		lakes: [lake]
	};
}

test('lake guards accept a course inside a dry island and reject one that crosses water', () => {
	const window = { origin: [0, 0] as const, bearing: 0, length: 1000, width: 1000 };
	expect(() =>
		createValleyEvolution({ valley: islandFixture(150), window, endYear: 25 })
	).not.toThrow();
	expect(() => createValleyEvolution({ valley: islandFixture(400), window, endYear: 25 })).toThrow(
		'reach-crosses-lake'
	);
});

test('a year grid uses the seeded terrace reader bound at construction', () => {
	const valley = Valley.create({ seed: 1201 });
	const recipe = valley.readTerrainGrid;
	if (!recipe) throw new Error('Expected the prepared terrace profile');
	let recipeReads = 0;
	let seedReads = 0;
	const source: ValleyData = {
		...valley,
		get seed() {
			seedReads++;
			return valley.seed;
		},
		readTerrainGrid(sample) {
			recipeReads++;
			return recipe(sample);
		}
	};
	const forecast = createValleyEvolution({ valley: source, endYear: 25 });
	const state = forecast.readYear(25);
	const seedCountBeforeGrid = seedReads;
	expect(state.grid).toBe(state.grid);
	expect(recipeReads).toBe(1);
	expect(seedReads).toBe(seedCountBeforeGrid);
});
