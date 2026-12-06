import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import {
	createTerrainSampler,
	readSoilStratum,
	readTerrainCorridorClearance,
	type TerrainSpec,
	type UtilitySpec
} from '../../domain/subsurface';
import { buildSubsurfaceSite, readSiteColumn, type SubsurfaceSiteSpec } from './index';

const flat = { mode: 'flat', datumZ: 0, origin: [0, 0] } as const;
const random = (seed = 35) => Random.create({ seed });
const survey = (works: Partial<SubsurfaceSiteSpec>, seed?: number) =>
	buildSubsurfaceSite({ address: 'board', terrain: flat, ...works }, random(seed));

test('U06 the same signed span clearance works over a water level and below a riverbed', () => {
	const terrain = {
		...flat,
		crossSection: {
			axis: 'x',
			knots: [
				[-5, 0],
				[-2, -4],
				[2, -4],
				[5, 0]
			]
		}
	} as const satisfies TerrainSpec;
	const bank = createTerrainSampler(terrain);
	const waterLevel = createTerrainSampler({ ...flat, datumZ: -1 });
	expect(readTerrainCorridorClearance(waterLevel, [-6, 0, 1], [6, 0, 1], 'above', 0.5, 1)).toBe(
		true
	);
	expect(readTerrainCorridorClearance(bank, [-6, 0, -2], [6, 0, -2], 'below', 0.5, 1)).toBe(false);
	const tunnel = {
		address: 'river-crossing',
		kind: 'tunnel',
		service: 'water',
		start: [-6, 0, -6],
		end: [6, 0, -6],
		radiusM: 0.4
	} as const;
	expect(survey({ terrain, utilities: [tunnel] }).utilities[0].route).toEqual([
		tunnel.start,
		tunnel.end
	]);
	expect(() =>
		survey({ terrain, utilities: [{ ...tunnel, start: [-6, 0, -2], end: [6, 0, -2] }] })
	).toThrow(/obstructed/);
});

test.each([
	['water', -1.8],
	['energy', -1.4],
	['drainage', -2.7]
] as const)('U07–U08 a roof riser enters the %s depth band before its main', (service, depth) => {
	const inlet = [0, 0, 4] as const;
	const entry = [0, 0, depth] as const;
	const end = [8, 0, depth - 0.1] as const;
	const spec = {
		address: service,
		kind: 'riser',
		service,
		start: inlet,
		end: entry,
		mainEnd: end,
		radiusM: 0.12
	} as const;
	expect(survey({ utilities: [spec] }).utilities[0].route).toEqual([inlet, entry, end]);
	expect(() => survey({ utilities: [{ ...spec, mainEnd: [8, 0, -0.25] }] })).toThrow(/depth band/);
});

test.each([7, 35, 123])(
	'U10–U11 cultural stock and a common groundwater plane survive terrain shifts at seed %i',
	(seed) => {
		const terrain = { mode: 'slope', datumZ: 0, origin: [0, 0], grade: [0.1, 0] } as const;
		const plots = [{ address: 'raised', min: [20, 2], max: [22, 4] }] as const;
		const site = survey({ terrain, groundwaterZ: -1.25, culturalPlots: plots }, seed);
		expect(site.remains).toHaveLength(1);
		const remains = site.remains[0].bounds;
		for (const x of [20, 22]) {
			const column = readSiteColumn(site, [x, 2]);
			expect(column.groundwaterZ).toBe(-1.25);
			expect(readSoilStratum(column, remains.min[2])?.kind).toBe('cultural');
			expect(readSoilStratum(column, remains.max[2])?.kind).toBe('cultural');
		}
		expect(remains.min[2]).toBeGreaterThan(0);
		expect(
			survey({ terrain: { ...terrain, grade: [2, 0] }, culturalPlots: plots }, seed).remains
		).toEqual([]);
	}
);

test('U13 a light well needs a shared wall reveal, depth, grade opening and clear sky', () => {
	const basement = { address: 'workshop', bounds: { min: [0, 0, -3], max: [4, 4, -0.5] } } as const;
	const well = {
		address: 'daylight',
		basement: basement.address,
		bounds: { min: [1, -1.6, -3], max: [3, 0, 0] },
		wallMarginM: 0.2
	} as const;
	const spec = {
		basements: [basement],
		lightWells: [well],
		section: { min: [-1, -3], max: [6, 5] }
	} as const;
	expect(survey(spec).lightWells[0].openingAreaM2).toBeCloseTo(4.2);
	expect(() => survey({ ...spec, lightWells: [{ ...well, wallMarginM: 1.3 }] })).toThrow(/opening/);
	expect(() =>
		survey({ ...spec, overhead: [{ id: 'canopy', bounds: { min: [0, -3, 1], max: [4, 0, 3] } }] })
	).toThrow(/sky/);
});

test.each([3, 35, 128])(
	'U14 vertical geothermal probes reach rock and respect works, spacing and 50 m at seed %i',
	(seed) => {
		const probe = {
			address: 'geo',
			kind: 'probe',
			service: 'energy',
			start: [0, 0, 0],
			end: [0, 0, -30],
			radiusM: 0.09
		} as const;
		const second = (x: number): UtilitySpec => ({
			...probe,
			address: 'geo-2',
			start: [x, 0, 0],
			end: [x, 0, -49.8]
		});
		expect(survey({ utilities: [probe, second(4)] }, seed).utilities).toHaveLength(2);
		expect(() => survey({ utilities: [probe, second(2)] }, seed)).toThrow(/obstructed/);
		expect(() => survey({ utilities: [{ ...probe, end: [0, 0, -50.1] }] }, seed)).toThrow(/depth/);
		expect(() => survey({ utilities: [{ ...probe, end: [0, 0, -2] }] }, seed)).toThrow(/depth/);
		const crossing = {
			address: 'tunnel',
			kind: 'tunnel',
			service: 'water',
			start: [-4, 0, -3],
			end: [4, 0, -3],
			radiusM: 0.4
		} as const;
		expect(() => survey({ utilities: [crossing, probe] }, seed)).toThrow(/obstructed/);
		expect(() =>
			survey(
				{
					utilities: [probe],
					basements: [{ address: 'store', bounds: { min: [-1, -1, -4], max: [1, 1, -1] } }]
				},
				seed
			)
		).toThrow(/obstructed/);
		expect(() =>
			survey(
				{
					utilities: [probe],
					footings: [
						{ address: 'pad', contact: { min: [-1, -1, -0.4], max: [1, 1, 0] }, loadKn: 60 }
					]
				},
				seed
			)
		).toThrow(/obstructed/);
	}
);
