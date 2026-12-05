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
	frameStudyMinStoreys: {
		value: 2,
		unit: 'count',
		meaning: 'Minimum height drawn for an ensemble body',
		rationale:
			'Every volume has an upper storey, so its gangways bridge above the podium instead of lying on it (#267).'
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
		value: 12,
		unit: 'deg',
		meaning: 'Lower end of the seeded yaw magnitude for individual frames',
		rationale: 'Makes the turn readable against the nominal bay at stage scale (#267).'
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
		rationale:
			'Turns steadily along the chain within the inspector yaw range; a steeper turn breaks the gangway fit between neighbours.'
	},
	frameStudyElevationRad: {
		value: 0.82,
		unit: 'rad',
		meaning: 'Camera elevation of the local-frame ensemble',
		rationale:
			'Looks steeply enough onto the plan that each turn reads against its nominal slot outline (#267).'
	},
	frameStudySlotLiftM: {
		value: 0.02,
		unit: 'm',
		meaning: 'Height of the nominal slot outline above the podium',
		rationale: 'Keeps the outline from fighting the podium surface for depth.'
	},
	frameStudySlotStrokePx: {
		value: 1.5,
		unit: 'px',
		meaning: 'Line weight of the nominal slot outline',
		rationale: 'Reads at tile scale beside the hairline grid guide.'
	},
	frameStudySlotOpacity: {
		value: 0.75,
		unit: 'ratio',
		meaning: 'Opacity of the nominal slot outline',
		rationale:
			'The outline is the reference each turn is read against, so it is stronger than a guide.'
	},
	frameStudyEndBearingDepthM: {
		value: 0.9,
		unit: 'm',
		meaning: 'Reach of the bearing under each gangway end, measured from the facade',
		principle: 'FORM-5'
	},
	frameStudyEndBearingHeightM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Depth of the bearing under each gangway end',
		principle: 'FORM-5'
	},
	frameStudyEndBearingWidthRatio: {
		value: 1.3,
		unit: 'ratio',
		meaning: 'Bearing width as a share of the gangway width',
		rationale: 'A seat slightly wider than the deck reads as the part that carries it.'
	}
});

export const frameStudyDefaults = settingValues(frameStudySettings);
