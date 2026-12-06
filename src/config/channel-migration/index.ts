import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	nodeSpacingM: {
		value: 100,
		unit: 'm',
		meaning: 'Target spacing of channel nodes',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	channelStepYears: {
		value: 2.5,
		unit: 'yr',
		meaning: 'Time advanced per channel step',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	keyIntervalYears: {
		value: 25,
		unit: 'yr',
		meaning: 'Maximum span between channel keyframes',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	migrationRateMPerYear: {
		value: 1,
		unit: 'm/yr',
		meaning: 'Reference migration rate',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	memoryWidths: {
		value: 1.5,
		unit: 'widths',
		meaning: 'Upstream memory length in channel widths',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	lagGain: {
		value: 2.5,
		unit: 'ratio',
		meaning: 'Gain on upstream memory',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	localGain: {
		value: 1,
		unit: 'ratio',
		meaning: 'Gain on local curvature',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	endTaperWidths: {
		value: 2,
		unit: 'widths',
		meaning: 'Pinned endpoint transition length',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	maxStepShare: {
		value: 0.25,
		unit: 'ratio',
		meaning: 'Maximum node travel relative to target spacing',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	minimumLoopWidths: {
		value: 3,
		unit: 'widths',
		meaning: 'Minimum arc separation for a neck cutoff',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	cutoffWidthRatio: {
		value: 1,
		unit: 'ratio',
		meaning: 'Maximum neck separation relative to channel width',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	minimumReachNodes: {
		value: 4,
		unit: 'nodes',
		meaning: 'Minimum number of nodes after a cutoff',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	maximumSteps: {
		value: 4000,
		unit: 'steps',
		meaning: 'Upper bound on stored integration steps',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	}
});

export const defaults = settingValues(settings);
