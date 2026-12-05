import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	accessWidthMinM: {
		value: 1,
		unit: 'm',
		meaning: 'Minimum clear width of an access object',
		rationale: 'Bound the dimensions of a single placeable object'
	},
	accessWidthMaxM: {
		value: 8,
		unit: 'm',
		meaning: 'Maximum width of a single access ribbon',
		rationale: 'Bound the dimensions of a single placeable object'
	},
	accessWidthStepM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Editing increment for access width',
		rationale: 'Bound the dimensions of a single placeable object'
	},
	walkwayWidthM: {
		value: 3.2,
		unit: 'm',
		meaning: 'Width of the elevated walking ribbon',
		principle: 'CITY-5'
	},
	deckThicknessM: {
		value: 0.55,
		unit: 'm',
		meaning: 'Thickness of pedestrian deck slabs',
		principle: 'CITY-5'
	},
	walkwayPierRadiusM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Radius of a pedestrian bearing column',
		principle: 'CITY-5'
	},
	stairWidthM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Width of one flight in a switchback',
		rationale: 'Two-way pedestrian access'
	},
	stairRiseM: {
		value: 0.18,
		unit: 'm',
		meaning: 'Maximum stair riser height',
		rationale: 'Draw walkable treads'
	},
	treadMinM: {
		value: 0.26,
		unit: 'm',
		meaning: 'Shortest going of one tread on an external flight',
		rationale: 'A steeper flight is rejected instead of drawn unwalkable.'
	},
	treadMaxM: {
		value: 0.34,
		unit: 'm',
		meaning: 'Longest going of one tread on an external flight',
		rationale: 'Spare facade length becomes landing, so a flight never flattens into a ramp.'
	},
	railHeightM: {
		value: 1.1,
		unit: 'm',
		meaning: 'Height of the handrail above the tread nosing or landing',
		rationale: 'Guard height for an exterior stair.'
	},
	railBarM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Side of the square rail and post section',
		rationale: 'A thin dark line beside the flight, as on a model stair.'
	},
	railPostSpacingM: {
		value: 1.2,
		unit: 'm',
		meaning: 'Largest distance between two rail posts',
		rationale: 'Posts read as a thin rhythm, not as a fence.'
	},
	stairLevelToleranceM: {
		value: 0.001,
		unit: 'm',
		meaning: 'Height difference below which two stair points count as one level',
		rationale: 'Absorbs floating-point noise in storey elevations.'
	},
	railInsetM: {
		value: 0.08,
		unit: 'm',
		meaning: 'Inset of the rail from the open edge of a flight or landing',
		rationale: 'Keeps the rail on the slab instead of floating at its edge.'
	}
});

export const defaults = settingValues(settings);
