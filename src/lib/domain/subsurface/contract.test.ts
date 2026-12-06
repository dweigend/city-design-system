import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import {
	buildBasementExcavation,
	buildBearingFoundation,
	buildClearanceRoute,
	buildCulturalRemains,
	buildSoilColumn,
	buildSubsurfaceUtility,
	createTerrainSampler,
	readClearSegment,
	readSoilStratum,
	soilKinds
} from './index';

const random = () => Random.create({ seed: 35 });
const base = { datumZ: 5, origin: [0, 0], grade: [0.2, 0] } as const;

test('flat, sloped and terraced ground sample continuously in world space', () => {
	const flat = createTerrainSampler({ ...base, mode: 'flat' });
	const slope = createTerrainSampler({ ...base, mode: 'slope' });
	const terrace = createTerrainSampler({
		...base,
		mode: 'terrace',
		terraceRiseM: 1,
		terraceRampFraction: 0.25
	});
	expect(flat.sampleTerrainHeight(100, 8)).toBe(5);
	expect(slope.sampleTerrainHeight(5, 8)).toBe(6);
	expect(terrace.sampleTerrainHeight(3, 0)).toBe(5);
	expect(terrace.sampleTerrainHeight(4, 0)).toBeCloseTo(5.2);
	for (const x of [-5, -1.25, 0, 3.75, 5])
		expect(terrace.sampleTerrainHeight(x - 0.000001, 0)).toBeCloseTo(
			terrace.sampleTerrainHeight(x + 0.000001, 0),
			5
		);
});

test('one addressed survey carries six contiguous strata and an absolute water table', () => {
	const rng = random();
	const before = rng.state;
	const a = buildSoilColumn('yard', 2, rng, -0.5);
	expect(a).toEqual(buildSoilColumn('yard', 2, rng, -0.5));
	expect(rng.state).toEqual(before);
	expect(a.groundwaterZ).toBe(-0.5);
	expect(a.strata.map(({ kind }) => kind)).toEqual([...soilKinds]);
	for (const [i, layer] of a.strata.entries()) {
		expect(layer.topZ).toBe(i ? a.strata[i - 1].bottomZ : a.groundZ);
		expect(layer.topZ).toBeGreaterThan(layer.bottomZ);
		expect(layer.bearingKpa).toBeGreaterThan(0);
		expect(layer.permeabilityMPerS).toBeGreaterThan(0);
	}
	const plot = { address: 'yard', min: [0, 0], max: [4, 3] } as const;
	const remains = buildCulturalRemains(a, plot, rng);
	if (!remains) throw new Error('Expected cultural remains');
	expect(buildCulturalRemains(a, plot, random())).toEqual(remains);
	expect(remains.bounds.min[2]).toBeGreaterThan(a.strata[1].bottomZ);
	expect(remains.bounds.max[2]).toBeLessThan(a.strata[1].topZ);
	const wall = buildCulturalRemains(a, { ...plot, kind: 'wall', ageTicks: 31 }, rng);
	if (!wall) throw new Error('Expected a buried wall');
	expect(wall.kind).toBe('wall');
	expect(wall.address).not.toBe(remains.address);
	expect(wall.ageTicks).toBe(31);
});

test('pressure, saturation and relief can promote a shallow bearing to competent rock', () => {
	const dry = buildSoilColumn('pad', 0, random(), -2);
	const pad = {
		address: 'pad',
		contact: { min: [0, 0, -0.2], max: [1, 1, -0.05] },
		loadKn: 45,
		terrainReliefM: 0
	} as const;
	expect(buildBearingFoundation(dry, pad).kind).toBe('shallow');
	expect(buildBearingFoundation({ ...dry, groundwaterZ: -0.1 }, pad).kind).toBe('pile');
	expect(buildBearingFoundation(dry, { ...pad, terrainReliefM: 0.9 }).kind).toBe('pile');
	const deep = buildBearingFoundation(dry, { ...pad, loadKn: 1000 });
	expect(deep.bearingStratum).toBe('bedrock');
	expect(deep.bounds.min[2]).toBeLessThan(dry.strata[5].topZ);
	expect(() => buildBearingFoundation(dry, { ...pad, loadKn: 5000 })).toThrow(/competent/);
});

test('basements account for excavation, waterproofing and drainage', () => {
	const column = buildSoilColumn('house', 0, random(), -1.25);
	const basement = buildBasementExcavation(column, {
		address: 'store',
		bounds: { min: [0, 0, -3], max: [2, 2, 0] }
	});
	expect(basement.excavation).toHaveLength(3);
	expect(basement.excavation.reduce((total, item) => total + item.volumeM3, 0)).toBeCloseTo(12);
	expect(basement.waterproofing).toBe('required');
	expect(basement.drainage).toBe('required');
});

test('a below-grade service detours with clearance against the complete segment', () => {
	const obstacle = { id: 'basement', bounds: { min: [-1, -1, -4], max: [1, 1, -1] } } as const;
	const obstacles = [obstacle];
	const a = [-4, 0, -2] as const;
	const b = [4, 0, -2] as const;
	expect(readClearSegment(a, b, obstacles, 0)).toBe(false);
	const service = buildSubsurfaceUtility(
		{
			address: 'power',
			kind: 'pipe',
			service: 'energy',
			start: a,
			end: b,
			radiusM: 0.25,
			clearanceM: 0.1
		},
		0,
		obstacles
	);
	expect(service.route.length).toBeGreaterThan(2);
	for (const [index, point] of service.route.slice(1).entries())
		expect(readClearSegment(service.route[index], point, obstacles, 0.35)).toBe(true);
	expect(buildClearanceRoute(a, [0, 0, -2], obstacles, { margin: 0.1 })).toBeUndefined();
	expect(() =>
		buildSubsurfaceUtility(
			{
				address: 'water',
				kind: 'cistern',
				service: 'water',
				bounds: obstacle.bounds
			},
			0,
			obstacles
		)
	).toThrow(/obstructed/);
});

test.each([1, 35, 91])('GRID-9 holds the surveyed base at 50 m for seed %i', (seed) => {
	const column = buildSoilColumn('deep', 0, Random.create({ seed }));
	expect(column.strata.at(-1)?.bottomZ).toBe(-50);
	expect(readSoilStratum(column, -50)?.kind).toBe('bedrock');
	expect(readSoilStratum(column, -50.001)).toBeUndefined();
	const excavate = (depth: number) =>
		buildBasementExcavation(column, {
			address: 'deep',
			bounds: { min: [0, 0, -depth], max: [1, 1, 0] }
		});
	expect(excavate(30).excavation.at(-1)?.stratum).toBe('bedrock');
	expect(excavate(50).excavation.reduce((sum, { volumeM3 }) => sum + volumeM3, 0)).toBeCloseTo(50);
	expect(() => excavate(50.001)).toThrow(/outside/);
});
