import { defineSettings, settingValues } from '../setting';

export const spanStudySettings = defineSettings({
	spanStudyCellM: {
		value: 10,
		unit: 'm',
		meaning: 'Nominal cell size in the span ensemble',
		principle: 'GRID-7'
	},
	spanStudyBlockedCellM: {
		value: 5,
		unit: 'm',
		meaning: 'Horizontal bay size for the blocked fixture',
		rationale: 'Reserves a separate bay for the blocker within stock span reach.'
	},
	spanStudyBlockedGapM: {
		value: 6.4,
		unit: 'm',
		meaning: 'Clear run through the blocked fixture before rotating its wings',
		rationale: 'Keeps the wings out of the occupied blocker bay with room for their yaw.'
	},
	spanStudyFillRange: {
		value: [0.66, 0.81],
		unit: 'ratio',
		meaning: 'Seeded X and Y fill interval',
		principle: 'GRID-7'
	},
	spanStudyHeightRange: {
		value: [0.73, 0.88],
		unit: 'ratio',
		meaning: 'Seeded storey height fill interval',
		principle: 'GRID-7'
	},
	spanStudyYawRange: {
		value: [-0.21, 0.21],
		unit: 'rad',
		meaning: 'Seeded yaw interval for each volume',
		principle: 'GRID-10'
	},
	spanStudyShiftRangeM: {
		value: [-0.55, 0.55],
		unit: 'm',
		meaning: 'Seeded horizontal shift off the nominal alignment',
		principle: 'GRID-10'
	},
	spanStudyGapM: {
		value: 4.35,
		unit: 'm',
		meaning: 'Nominal bridge gap between paired faces',
		principle: 'FORM-5'
	},
	spanStudyStairRiseM: {
		value: 0.85,
		unit: 'm',
		meaning: 'Threshold difference in stair mode',
		principle: 'FORM-5'
	},
	spanStudyBlockFill: {
		value: [0.23, 0.45, 0.75],
		unit: 'ratio',
		meaning: 'Size of the rotated blocking volume',
		principle: 'GRID-10'
	},
	spanStudyOptionalBodyChance: {
		value: 0.5,
		unit: 'probability',
		meaning: 'Chance of an extra wing behind the bridge pair',
		principle: 'GRID-10'
	},
	spanStudyBearingRad: {
		value: 0.38,
		unit: 'rad',
		meaning: 'Camera bearing for the span study',
		rationale: 'Shows both landings and columns broadside, with the depth of the hosts.'
	},
	spanStudyElevationRad: {
		value: Math.PI / 6,
		unit: 'rad',
		meaning: 'Camera elevation for the span study',
		rationale:
			'The module-study elevation: shows the deck from above and the space under it without a close, low perspective (#267).'
	},
	spanStudyFit: {
		value: 0.8,
		unit: 'ratio',
		meaning: 'Projected ensemble share of the viewport',
		rationale: 'Shows the full silhouette at tile scale.'
	}
});

export const spanStudyDefaults = settingValues(spanStudySettings);
