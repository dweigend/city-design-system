import { defineSettings, settingValues } from '../setting';

export const sinkStudySettings = defineSettings({
	sinkStudyCellM: {
		value: 5,
		unit: 'm',
		meaning: 'Width, depth and storey height of each study bay',
		rationale:
			'The stock inset leaves wide enough walls for a roof pocket and a wall pocket in one bay.'
	},
	sinkStudyDepthM: {
		value: [0.55, 0.72, 0.9],
		unit: 'm',
		meaning: 'Minimum, default and maximum insertion depth',
		principle: 'FORM-15'
	},
	sinkStudyJointM: {
		value: [0, 0.22, 0.28],
		unit: 'm',
		meaning: 'Minimum, default and maximum clearance per side',
		principle: 'FORM-15'
	},
	sinkStudyStepM: {
		value: 0.01,
		unit: 'm',
		meaning: 'Inspector step for depth and joint',
		rationale:
			'A centimetre step makes adjustments visible without changing the box topology at incidental noise.'
	},
	sinkStudyRoofFill: {
		value: [0.64, 0.66, 0.34],
		unit: 'ratio',
		meaning: 'XYZ fill of the roof guest in its reserved cells',
		rationale: 'Leaves rim clearance and enough exposed height at maximum insertion depth.'
	},
	sinkStudyBridgeFillY: {
		value: 1,
		unit: 'ratio',
		meaning: 'Width fill of the guest that intersects two roof hosts',
		rationale: 'The guest spans the inset gap into the neighboring pocket.'
	},
	sinkStudyWallFill: {
		value: [0.5, 0.32, 1],
		unit: 'ratio',
		meaning: 'XYZ fill of the wall guest',
		rationale:
			'The ground-based guest stands on its existing foundation and leaves a web behind the cut.'
	},
	sinkStudyBridgeChance: {
		value: 0.48,
		unit: 'ratio',
		meaning: 'Chance that the roof guest intersects two hosts',
		rationale: 'The seed sample shows both a local roof box and a cross-bay insert.'
	},
	sinkStudyBearingRad: {
		value: -0.68,
		unit: 'rad',
		meaning: 'Camera bearing toward the wall pocket and roof joints',
		rationale: 'Shows the entry faces and the depth of the roof pockets.'
	},
	sinkStudyElevationRad: {
		value: 0.62,
		unit: 'rad',
		meaning: 'Camera elevation above the joint',
		rationale: 'Shows the far side of the roof joint beside the visible wall pocket.'
	},
	sinkStudyFit: {
		value: 0.9,
		unit: 'ratio',
		meaning: 'Camera fill around the resolved body vertices',
		rationale: 'Frames the actual house closely enough to read the clearances.'
	}
});
export const sinkStudyDefaults = settingValues(sinkStudySettings);
