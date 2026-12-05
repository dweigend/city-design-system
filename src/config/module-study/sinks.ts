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
		value: [0, 0.32, 0.4],
		unit: 'm',
		meaning: 'Minimum, default and maximum clearance per side',
		principle: 'FORM-15',
		rationale:
			'The default joint stays several pixels wide at tile scale, so the pocket reads (#267).'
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
		value: 0.82,
		unit: 'rad',
		meaning: 'Camera elevation above the joint',
		rationale:
			'Looks down into the roof joints, so the pocket rim reads around the guest, beside the visible wall pocket (#267).'
	},
	sinkStudyFit: {
		value: 0.84,
		unit: 'ratio',
		meaning: 'Camera fill around the resolved body vertices',
		rationale: 'Frames the actual house closely enough to read the clearances.'
	}
});
export const sinkStudyDefaults = settingValues(sinkStudySettings);

// Grid addresses in XYZ. Roof guest uses an adjoining reserved cell for the two-host variant.
export const sinkStudyLayout = {
	hosts: [
		{ id: 'west', cells: [[0, 1, 0]] },
		{ id: 'middle', cells: [[1, 1, 0]] },
		{ id: 'east', cells: [[2, 1, 0]] }
	],
	guests: [
		{ id: 'roof-box', cells: [[0, 1, 1]], target: 'west', face: 'roof' },
		{ id: 'wall-box', cells: [[1, 0, 0]], target: 'middle', face: 'wall' },
		{ id: 'roof-studio', cells: [[2, 1, 1]], target: 'east', face: 'roof' }
	],
	extension: [0, 2, 1]
} as const;
