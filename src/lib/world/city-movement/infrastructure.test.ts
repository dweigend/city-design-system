import { expect, test } from 'bun:test';
import type { Vec2 } from '../../core/geometry';
import type { MovementNode } from '../../domain/movement-network';
import { createStraightLevelTransitLine, railDeckThicknessM } from '../../domain/transit-line';
import { createCitySite, readCityGrid, type CityTerrainSampler } from '../city-site';
import { createLocalCityRailSurvey, createCityBridge } from './index';
import { occupiedClearance } from './clearance';
import { stationDockClear } from './links';
import { createBridgePatchCheck, readSurfaceBound } from './terrain-bound';

function rectangle([x, y]: Vec2, [u, v]: Vec2, halfWidth: number) {
	const run = Math.hypot(u - x, v - y);
	const dx = run ? (halfWidth * Math.abs(v - y)) / run : halfWidth;
	const dy = run ? (halfWidth * Math.abs(u - x)) / run : halfWidth;
	return [
		Math.min(x, u) - dx,
		Math.max(x, u) + dx,
		Math.min(y, v) - dy,
		Math.max(y, v) + dy
	] as const;
}

test('rejects a raised bank under the outer deck even when the bridge centerline clears', () => {
	const from: MovementNode = { id: 'west', position: [0, 0, 2], level: 'ground' };
	const to: MovementNode = { id: 'east', position: [40, 0, 2], level: 'ground' };
	const flat: CityTerrainSampler = (x) => {
		const waterClearance = Math.max(6 - x, x - 34);
		return waterClearance < 0
			? { height: -1, waterKind: 'river', waterClearance, waterHeight: 0 }
			: { height: 2, waterKind: null, waterClearance };
	};
	const flatUpper = (minX: number, maxX: number) => (minX <= 6 || maxX >= 34 ? 2 : 0);
	const ordinary = createCitySite(flat, {
		readSurfaceUpperM: (a, b, half) => {
			const [x, u] = rectangle(a, b, half);
			return flatUpper(x, u);
		}
	});
	const raised: CityTerrainSampler = (x, y) =>
		x >= 6 && x <= 8 && y >= 1.5 ? { height: 4, waterKind: null, waterClearance: 0 } : flat(x, y);
	const bank = createCitySite(raised, {
		readSurfaceUpperM: (a, b, half) => {
			const [x, u, , v] = rectangle(a, b, half);
			return x <= 8 && u >= 6 && v >= 1.5 ? 4 : flatUpper(x, u);
		}
	});
	expect(raised(7, 0)).toEqual(flat(7, 0));
	expect(createCityBridge('open', from, to, [], ordinary)).toBeDefined();
	expect(createCityBridge('bank', from, to, [], bank)).toBeUndefined();
	const blockedLanding: CityTerrainSampler = (x, y) =>
		x === 0 && y > 1 ? { height: 2.5, waterKind: null, waterClearance: 1 } : flat(x, y);
	const landing = createCitySite(blockedLanding, {
		readSurfaceUpperM: (a, b, half) => {
			const [x, u, , v] = rectangle(a, b, half);
			return x <= 0 && u >= 0 && v > 1 ? 2.5 : flatUpper(x, u);
		}
	});
	expect(createCityBridge('landing', from, to, [], landing)).toBeUndefined();
});

function spikeTerrain(peak: Vec2, height: number) {
	const ground: CityTerrainSampler = (x, y) => ({
		height: x === peak[0] && y === peak[1] ? height : 0,
		waterKind: null,
		waterClearance: Infinity
	});
	const site = createCitySite(ground, {
		readSurfaceUpperM: (a, b, half) => {
			const [x, u, y, v] = rectangle(a, b, half);
			return x <= peak[0] && u >= peak[0] && y <= peak[1] && v >= peak[1] ? height : 0;
		}
	});
	return { site, ground };
}

test('the bridge area bound catches a crest between one-meter probes', () => {
	const from: MovementNode = { id: 'west', position: [0, 0, 2.93], level: 'ground' };
	const to: MovementNode = { id: 'east', position: [40, 0, 2.93], level: 'ground' };
	const { site, ground } = spikeTerrain([10.5, 1], 10);
	const flat = createCitySite(() => ({ height: 0, waterKind: null, waterClearance: Infinity }), {
		readSurfaceUpperM: () => 0
	});
	expect(createCityBridge('clear', from, to, [], flat)).toBeDefined();
	expect(createCityBridge('spike', from, to, [], site)).toBeUndefined();
	expect(createCityBridge('unbounded', from, to, [], createCitySite(ground))).toBeUndefined();
});

test('a rising right-angle bridge clears terrain against the underside diagonal', () => {
	const from: MovementNode = { id: 'west', position: [0, 0, 9.708], level: 'ground' };
	const bend = [16, 0, 11.628] as const;
	const to: MovementNode = { id: 'south', position: [16, -16, 13.548], level: 'ground' };
	const { site } = spikeTerrain([14.5, 0], 10.9);
	const flat = spikeTerrain([14.5, 0], 0).site;
	// At the spike, the mesh underside sits at 10.798 m. The top face's diagonal
	// would place the underside higher, leaving the hidden collision undetected.
	expect(createCityBridge('clear-bend', from, to, [bend], flat)).toBeDefined();
	expect(createCityBridge('blocked-bend', from, to, [bend], site)).toBeUndefined();
});

test('the full dock width catches a crest between its centerline and edge', () => {
	const top: MovementNode = { id: 'stair', position: [0, 0, 10], level: 2 };
	const platform: MovementNode = { id: 'platform', position: [10, 0, 10], level: 2 };
	const { site, ground } = spikeTerrain([5.5, 0.8], 20);
	const clear = occupiedClearance(() => []);
	expect(ground(5.5, 0).height).toBe(0);
	expect(ground(5.5, 1.6).height).toBe(0);
	expect(stationDockClear(top, platform, () => 0, clear)).toBe(true);
	expect(stationDockClear(top, platform, readSurfaceBound(site), clear)).toBe(false);
});

test('requires a conservative alternate terrain bound and clears a crest between rail probes', () => {
	const layout = readCityGrid(createCitySite(), 500);
	const crestM = 20;
	const heightAt = (x: number) => Math.max(0, crestM - 100 * Math.abs(x - 2));
	const ground: CityTerrainSampler = (x) => ({
		height: heightAt(x),
		waterKind: null,
		waterClearance: 20
	});
	expect(() => createLocalCityRailSurvey(createCitySite(ground), layout)).toThrow(
		'conservative surface bound'
	);
	const site = createCitySite(ground, {
		readSurfaceUpperM: ([a], [b]) =>
			Math.max(heightAt(a), heightAt(b), Math.min(a, b) <= 2 && Math.max(a, b) >= 2 ? crestM : 0)
	});
	const survey = createLocalCityRailSurvey(site, layout);
	const line = createStraightLevelTransitLine({
		corridors: [
			[
				[0, 0],
				[120, 0]
			]
		],
		readGround: (x) => ({ heightM: heightAt(x), dryClearanceM: 20 }),
		readSpanUpperM: survey.readSpanUpperM,
		constraints: { maximumViaductRiseM: 32 },
		dockReachM: 0
	});
	expect(heightAt(0)).toBe(0);
	expect(heightAt(4)).toBe(0);
	expect(survey.readSpanUpperM([0, 0], [8, 0], 3)).toBe(crestM);
	expect((line?.points[0][2] ?? 0) - railDeckThicknessM).toBeGreaterThan(crestM);
});

test('bridge patch fast path keeps the valley strip bound and closed clearance threshold', () => {
	const site = createCitySite();
	const fits = createBridgePatchCheck(site);
	const readBound = readSurfaceBound(site);
	if (!fits || !readBound) throw new Error('Expected the valley terrain bound');
	const boxes = [
		[52.126, 192.162, 53.75, 192.25],
		[122.1, 232.61, 123.11, 237.8],
		[52, 192, 60, 200],
		[52, 192, 61, 200],
		[52, 192, 52, 192]
	] as const;
	for (const [minX, minY, maxX, maxY] of boxes) {
		const x = (minX + maxX) / 2;
		const y = (minY + maxY) / 2;
		const width = maxX - minX;
		const depth = maxY - minY;
		const bound =
			width >= depth
				? readBound([minX, y], [maxX, y], depth / 2)
				: readBound([x, minY], [x, maxY], width / 2);
		expect(fits(minX, minY, maxX, maxY, bound, bound)).toBe(true);
		expect(fits(minX, minY, maxX, maxY, bound - 0.000001, bound - 0.000001)).toBe(false);
	}
});
