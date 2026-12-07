import { defineSettings, settingValues } from '../setting';

/** Connection profile sizes and gangway fit limits. */
export const settings = defineSettings({
	collarScaleRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Collar outline as a share of the shared face',
		principle: 'FORM-5'
	},
	gangwayWidthM: {
		value: 1.4,
		unit: 'm',
		meaning: 'Width of a gangway deck',
		rationale: 'Reads as a walkway, not as a floor.'
	},
	gangwayDeckThicknessM: {
		value: 0.25,
		unit: 'm',
		meaning: 'Thickness of a gangway deck',
		principle: 'FORM-6'
	},
	gangwayMaxSpanM: {
		value: 9,
		unit: 'm',
		meaning: 'Longest horizontal span between the two ports of a gangway',
		rationale: 'About one and a half plan cells: a gangway crosses one empty cell, not a block.'
	},
	facingMinCosine: {
		value: 0.8,
		unit: 'ratio',
		meaning: 'Least cosine between a port normal and the direction to the port it faces',
		rationale: 'Two gangway ports must look at each other, not past each other.'
	},
	spanMinM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Minimum open run between span ports',
		principle: 'FORM-5'
	},
	spanMaxM: {
		value: 10,
		unit: 'm',
		meaning: 'Maximum open run between span ports',
		principle: 'FORM-5'
	},
	spanStepM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Inspector step for span reach',
		rationale: 'Allows precise port matching.'
	},
	spanHeightToleranceM: {
		value: 0.001,
		unit: 'm',
		meaning: 'Tolerance for a level landing and positive clearance',
		principle: 'GRID-10'
	},
	spanHeadroomM: {
		value: 2.1,
		unit: 'm',
		meaning: 'Free height above a circulation span',
		principle: 'FORM-5'
	},
	spanLandingLiftM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Threshold drop from the centre of a side aperture',
		rationale: 'Reserves headroom above the walkway.'
	},
	spanStairMaxSlope: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Greatest stair rise per unit run',
		rationale: 'Rejects nearly vertical flights.'
	},
	spanTubeRadiusM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Outer radius of the circulation tube',
		principle: 'FORM-5'
	},
	spanTubeWallM: { value: 0.16, unit: 'm', meaning: 'Tube wall thickness', principle: 'FORM-6' },
	spanTubeCenterM: {
		value: 1.1,
		unit: 'm',
		meaning: 'Tube axis rise above its deck',
		rationale: 'Fits a walkable floor near the bottom of the tube.'
	},
	spanTubeDeckThicknessM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Depth between the tube walkway and its flat support seat',
		rationale: 'The seat projects below the shell so the columns meet a planar underside.'
	},
	spanTubeSides: {
		value: 16,
		unit: 'segments',
		meaning: 'Circumferential tube resolution',
		rationale: 'Keeps the connector round at study scale.'
	},
	spanSupportWidthM: {
		value: 0.36,
		unit: 'm',
		meaning: 'Square column width at the support seat',
		principle: 'FORM-13'
	},
	spanSupportInsetRatio: {
		value: 0.22,
		unit: 'ratio',
		meaning: 'Support inset from each landing as a share of the run',
		principle: 'FORM-13'
	},
	spanSupportMaxRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Largest end overhang relative to the supported distance',
		principle: 'FORM-13'
	},
	spanSupportLoadKN: {
		value: 12,
		unit: 'kN',
		meaning: 'Nominal span load allotted to each support',
		principle: 'FORM-14'
	},
	apertureToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Allowed offset between a gangway deck edge and its port aperture',
		rationale: 'Preserves the fit of decks that meet slightly uneven openings.'
	}
});

export const defaults = settingValues(settings);
