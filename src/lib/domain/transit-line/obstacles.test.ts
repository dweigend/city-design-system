import { expect, test } from 'bun:test';
import { defaults } from '../../../config/transit-line';
import { createStraightLevelTransitLine } from './index';

const localSurvey = {
	corridors: [
		[
			[0, 0],
			[120, 0]
		]
	] as const,
	readGround: () => ({ heightM: 0, dryClearanceM: 20 }),
	readSpanUpperM: () => 0,
	constraints: { maximumViaductRiseM: 32 },
	dockReachM: 0
};

test('keeps tangency in the closed lateral clearance of a local guideway', () => {
	const radius = defaults.railWidthM / 2 + defaults.railSideClearanceM;
	const withObstacle = (y: number) =>
		createStraightLevelTransitLine({
			...localSurvey,
			obstacles: [
				{
					outline: [
						[40, y],
						[50, y],
						[50, y + 1],
						[40, y + 1]
					],
					topM: 20
				}
			]
		});
	expect(withObstacle(radius)).toBeUndefined();
	expect(withObstacle(radius + 0.001)).toBeDefined();
});

test('keeps edge contact for a bearing whose top and base share XY', () => {
	const radius = defaults.railPierRadiusM + defaults.railSideClearanceM;
	const pierX = defaults.pierIntervalM;
	const withObstacle = (y: number) =>
		createStraightLevelTransitLine({
			...localSurvey,
			obstacles: [
				{
					outline: [
						[pierX - 1, y],
						[pierX + 1, y],
						[pierX + 1, y + 1],
						[pierX - 1, y + 1]
					],
					topM: 0
				}
			]
		})?.piers.map(({ base }) => base[0]);
	expect(withObstacle(radius)).toEqual([0, 120]);
	expect(withObstacle(radius + 0.001)).toEqual([0, pierX, 120]);
});
