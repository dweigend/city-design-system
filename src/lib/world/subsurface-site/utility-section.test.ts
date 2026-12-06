import { expect, test } from 'bun:test';
import { interpolation, type Vec3 } from '../../core/geometry';
import { Random } from '../../core/random';
import {
	buildSubsurfaceUtility,
	buildUtilityGeometry,
	type UtilitySpec
} from '../../domain/subsurface';
import { buildSubsurfaceSite } from './index';
import { readSectionCutters } from './section-cuts';

const water = {
	address: 'water',
	kind: 'pipe',
	service: 'water',
	radiusM: 0.2,
	start: [0, 0, -2.5],
	end: [8, 0, -2.5]
} as const satisfies UtilitySpec;

test('a water main passport measures depth from elevated local grade to its axis', () => {
	const site = buildSubsurfaceSite(
		{
			address: 'elevated',
			terrain: {
				mode: 'flat',
				datumZ: 0,
				origin: [0, 0],
				crossSection: {
					axis: 'x',
					knots: [
						[0, 10],
						[10, 10]
					]
				}
			},
			utilities: [{ ...water, start: [0, 0, 8], end: [8, 0, 8] }]
		},
		Random.create({ seed: 35 })
	);
	expect(site.utilities[0].route).toEqual([
		[0, 0, 8],
		[8, 0, 8]
	]);
	expect(site.passports.volumes.water.foundation.depthM).toBe(2);
});

test('a later main respects the larger clearance of an existing parallel conduit', () => {
	const first = buildSubsurfaceUtility({ ...water, clearanceM: 1 }, 0, []);
	const parallel = (offset: number) =>
		({
			...water,
			address: 'second',
			clearanceM: 0.1,
			start: [0, offset, -2.5],
			end: [8, offset, -2.5]
		}) as const;
	expect(first.obstacles[0].clearanceM).toBe(1);
	expect(() => buildSubsurfaceUtility(parallel(0.8), 0, first.obstacles)).toThrow(/obstructed/);
	const outside = parallel(1.41);
	expect(buildSubsurfaceUtility(outside, 0, first.obstacles).route).toEqual([
		outside.start,
		outside.end
	]);
});

test('the 90 degree riser cutout encloses its outer bend and shares the visible joint ring', () => {
	const entry: Vec3 = [0, 0, -2];
	const riser = buildSubsurfaceUtility(
		{
			...water,
			kind: 'riser',
			start: [0, 0, 4],
			end: entry,
			mainEnd: [8, 0, -2]
		},
		0,
		[]
	);
	const [first, second] = riser.obstacles;
	if (!first.cutRings || !second.cutRings) throw new Error('Expected cut rings for both spans');
	const joint = first.cutRings[1];
	expect(joint).toBe(second.cutRings[0]);
	const { shape } = buildUtilityGeometry(riser);
	if (shape.kind !== 'mesh') throw new Error('Expected a conduit sweep');
	expect(shape.positions).toEqual([...first.cutRings[0], ...joint, ...second.cutRings[1]].flat());
	const corner = joint.find(([x, , z]) => x < -0.08 && z < -2.08);
	if (!corner) throw new Error('Expected an outer corner beyond both perpendicular ends');
	const cutters = readSectionCutters(riser.obstacles);
	for (const point of [corner, interpolation(entry, corner, 0.96)])
		expect(cutters.some(({ planes }) => planes.every((plane) => plane(point) <= 1e-9))).toBe(true);
});

test('a water main passport samples terrain-break peaks inside a straight span', () => {
	const site = buildSubsurfaceSite(
		{
			address: 'ridge',
			terrain: {
				mode: 'flat',
				datumZ: 0,
				origin: [0, 0],
				crossSection: {
					axis: 'x',
					knots: [
						[0, 0],
						[5, 1],
						[10, 0]
					]
				}
			},
			utilities: [{ ...water, start: [0, 0, -2], end: [10, 0, -2] }]
		},
		Random.create({ seed: 35 })
	);
	expect(site.passports.volumes.water.foundation.depthM).toBeCloseTo(3);
});

test('cistern clearance is enforced symmetrically regardless of construction order', () => {
	const cistern = {
		address: 'cistern',
		kind: 'cistern',
		service: 'water',
		clearanceM: 1,
		bounds: { min: [2, 1, -4], max: [6, 3, -1.5] }
	} as const satisfies UtilitySpec;
	const insideZone = {
		...water,
		address: 'inside-zone-pipe',
		clearanceM: 0.1,
		start: [3, 0.4, -2.5],
		end: [5, 0.4, -2.5]
	} as const satisfies UtilitySpec;
	const passingPipe = {
		...water,
		address: 'passing-pipe',
		clearanceM: 0.1,
		start: [0, 0.4, -2.5],
		end: [8, 0.4, -2.5]
	} as const satisfies UtilitySpec;
	const firstCistern = buildSubsurfaceUtility(cistern, 0, []);
	expect(firstCistern.obstacles[0].clearanceM).toBe(1);
	expect(() => buildSubsurfaceUtility(insideZone, 0, firstCistern.obstacles)).toThrow(/obstructed/);
	const detoured = buildSubsurfaceUtility(passingPipe, 0, firstCistern.obstacles);
	expect(detoured.route.length).toBeGreaterThan(2);
	expect(Math.min(...detoured.route.map(([, y]) => y))).toBeLessThanOrEqual(-0.2);
	const firstPipe = buildSubsurfaceUtility(insideZone, 0, []);
	expect(() => buildSubsurfaceUtility(cistern, 0, firstPipe.obstacles)).toThrow(/obstructed/);
	const cornerPipe = {
		...water,
		address: 'corner-pipe',
		clearanceM: 0.1,
		start: [1, 0, -2.5],
		end: [1, -4, -2.5]
	} as const satisfies UtilitySpec;
	expect(buildSubsurfaceUtility(cornerPipe, 0, firstCistern.obstacles).route).toEqual([
		cornerPipe.start,
		cornerPipe.end
	]);
	const cornerFirst = buildSubsurfaceUtility(cornerPipe, 0, []);
	expect(buildSubsurfaceUtility(cistern, 0, cornerFirst.obstacles).address).toBe('cistern');
});
