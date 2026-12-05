import { defineSettings, settingValues } from '../setting';

export const frameStudySettings = defineSettings({
	frameStudyCellM: {
		value: 5,
		unit: 'm',
		meaning: 'Square carrier bay for the local-frame ensemble',
		rationale: 'Leaves one walkable gangway gap between volumes.'
	},
	frameStudyStoreyM: {
		value: 3.2,
		unit: 'm',
		meaning: 'Storey height of the local-frame ensemble',
		rationale: 'Leaves room for the floor inset and the connecting deck.'
	},
	frameStudyMaxStoreys: {
		value: 3,
		unit: 'count',
		meaning: 'Maximum height drawn for an ensemble body',
		rationale: 'Distinguishes low wings from taller volumes.'
	},
	frameStudyMinVolumes: {
		value: 3,
		unit: 'count',
		meaning: 'Minimum occupied positions in the ensemble',
		rationale: 'Includes two successive connections.'
	},
	frameStudyMaxVolumes: {
		value: 5,
		unit: 'count',
		meaning: 'Maximum occupied positions in the ensemble',
		rationale: 'Completes the double turn of the chain.'
	},
	frameStudyOffsetM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Common offset of the ensemble from nominal slots',
		rationale: 'Makes translation measurable at zero yaw.'
	},
	frameStudyMinYawDeg: {
		value: 7,
		unit: 'deg',
		meaning: 'Lower end of the seeded yaw magnitude for individual frames',
		rationale: 'Makes the turn visible against the nominal bay.'
	},
	frameStudyMaxYawDeg: {
		value: 24,
		unit: 'deg',
		meaning: 'Upper end of the seeded yaw magnitude for individual frames',
		rationale: 'Leaves some angular headroom for connecting the ports.'
	},
	frameStudyPolarRadiusM: {
		value: 0.75,
		unit: 'm',
		meaning: 'Radius of a polar placement around each volume pivot',
		rationale: 'Maintains a readable shift within the surrounding gap.'
	},
	frameStudyPolarSweepDeg: {
		value: 100,
		unit: 'deg',
		meaning: 'Arc sampled around the ensemble volume pivots',
		rationale: 'Keeps the radial placement near the neighboring bays.'
	},
	frameStudyTwistDeg: {
		value: 40,
		unit: 'deg',
		meaning: 'Total turning across the ensemble twist field',
		rationale: 'Turns steadily along the chain within the inspector yaw range.'
	}
});

export const frameStudyDefaults = settingValues(frameStudySettings);
