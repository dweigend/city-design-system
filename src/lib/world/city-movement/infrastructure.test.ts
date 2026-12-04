import { expect, test } from 'bun:test';
import type { MovementNode } from '../../domain/movement-network';
import { createStraightLevelTransitLine, railDeckThicknessM } from '../../domain/transit-line';
import { createCitySite, type CityTerrainSampler } from '../city-site';
import { createLocalCityRailSurvey, createCityBridge } from './index';
import { cityMovementExample } from './example';

test('rejects a raised bank under the outer deck even when the bridge centerline clears', () => {
	const from: MovementNode = { id: 'west', position: [0, 0, 2], level: 'ground' };
	const to: MovementNode = { id: 'east', position: [40, 0, 2], level: 'ground' };
	const flat: CityTerrainSampler = (x) =>
		x > 4 && x < 36
			? { height: -1, waterKind: 'river', waterClearance: -1, waterHeight: 0 }
			: { height: 2, waterKind: null, waterClearance: 1 };
	const raised: CityTerrainSampler = (x, y) =>
		x >= 6 && x <= 8 && y >= 1.5 ? { height: 4, waterKind: null, waterClearance: 1 } : flat(x, y);
	expect(raised(7, 0)).toEqual(flat(7, 0));
	expect(createCityBridge('open', from, to, [], flat)).toBeDefined();
	expect(createCityBridge('bank', from, to, [], raised)).toBeUndefined();
	const blockedLanding: CityTerrainSampler = (x, y) =>
		x === 0 && y > 1 ? { height: 2.5, waterKind: null, waterClearance: 1 } : flat(x, y);
	expect(createCityBridge('landing', from, to, [], blockedLanding)).toBeUndefined();
});

test('requires a conservative alternate terrain bound and clears a crest between rail probes', () => {
	const { layout } = cityMovementExample();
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
