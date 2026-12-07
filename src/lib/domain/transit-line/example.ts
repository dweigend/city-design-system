import {
	createStraightLevelTransitLine,
	createRailPierObject,
	createStationPlatformObject
} from './index';

/** A level guideway over an analytic slope with a shallow flooded band. */
export function transitExample() {
	return createStraightLevelTransitLine({
		corridors: [
			[
				[0, 0],
				[600, 0]
			],
			[
				[0, 50],
				[600, 50]
			]
		],
		readGround: (x, y) => ({ heightM: x / 36, dryClearanceM: Math.abs(y) - 15 }),
		readSpanUpperM: (a, b) => Math.max(a[0], b[0]) / 36,
		catchments: [{ id: 'orchard', approaches: [{ id: 'entrance', point: [100, 60] }] }],
		dockReachM: 30
	});
}

/** An offset pier and one platform on a horizontal track axis. */
export function example() {
	return {
		pier: createRailPierObject('bearing', [0, 0, 0], [2, 0, 8]),
		station: createStationPlatformObject('station', [2, 0, 8], [3, 4])
	};
}

/** A pair of towers makes the first parallel alignment unusable at viaduct height. */
export function localViaductExample() {
	return createStraightLevelTransitLine({
		corridors: [
			[
				[0, 0],
				[120, 0]
			],
			[
				[0, 12],
				[120, 12]
			]
		],
		readGround: () => ({ heightM: 0, dryClearanceM: 20 }),
		readSpanUpperM: () => 1,
		obstacles: [
			{
				outline: [
					[30, 2],
					[40, 2],
					[40, 8],
					[30, 8]
				],
				topM: 120
			},
			{
				outline: [
					[70, 18],
					[85, 18],
					[85, 26],
					[70, 26]
				],
				topM: 210
			}
		],
		constraints: { maximumViaductRiseM: 20 },
		dockReachM: 0
	});
}
