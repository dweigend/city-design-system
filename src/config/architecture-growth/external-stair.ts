import { defineSettings, settingValues } from '../setting';

/** Placement and load of an external stair run along a module facade (#205). */
export const externalStairSettings = defineSettings({
	stairFacadeGapM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Clear gap between a module face and the inner edge of its external stair',
		principle: 'FORM-5',
		rationale: 'The stair reads as its own body joined to the facade, not merged into it.'
	},
	stairLandingLengthM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Length of the landing in front of a level port, along the facade',
		principle: 'CITY-17',
		rationale: 'Room to turn and open a door at every reachable level.'
	},
	externalStairWidthM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Default clear width of an external flight and its landings',
		rationale: 'Matches the width of one flight in the movement network.',
		bounds: { exclusiveMin: 0 }
	},
	stairToleranceM: {
		value: 1e-6,
		unit: 'm',
		meaning: 'Distance below which two stair stations or heights coincide',
		rationale: 'Absorbs floating-point noise in port frames and storey elevations.'
	},
	stairLoadKNPerM2: {
		value: 4,
		unit: 'kN/m²',
		meaning: 'Nominal live and dead load of an external stair per square meter of plan',
		principle: 'FORM-13',
		rationale: 'A crowd on an exterior stair, so the run takes part in the gravity check.'
	}
});

/** Default values of the external stair settings. */
export const externalStair = settingValues(externalStairSettings);
