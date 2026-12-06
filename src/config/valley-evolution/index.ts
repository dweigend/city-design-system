import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	forecastMobility: {
		value: 1,
		unit: 'ratio',
		meaning: 'Default multiplier on calibrated channel migration',
		rationale: 'The default forecast uses the calibrated baseline',
		bounds: { min: 0 }
	},
	forecastStartYear: {
		value: 0,
		unit: 'yr',
		meaning: 'Default forecast anchor year',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	forecastEndYear: {
		value: 2000,
		unit: 'yr',
		meaning: 'Default forecast final year',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	cellM: {
		value: 20,
		unit: 'm',
		meaning: 'Spacing of sweep record cells',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	forecastWindowLengthM: {
		value: 4000,
		unit: 'm',
		meaning: 'Length of the meander study window',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	forecastWindowWidthM: {
		value: 3000,
		unit: 'm',
		meaning: 'Width of the meander study window',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	reachPaddingM: {
		value: 800,
		unit: 'm',
		meaning: 'Pinned transition beyond each end of the window',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	fieldPaddingM: {
		value: 240,
		unit: 'm',
		meaning: 'Sweep record margin around the visible window',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	terraceResistanceHeightM: {
		value: 6,
		unit: 'm',
		meaning: 'Terrace rise that halves migration speed',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	resistanceSampleM: {
		value: 40,
		unit: 'm',
		meaning: 'Spacing of prepared terrace resistance samples',
		rationale: 'Four samples span the standard wet channel width',
		bounds: { exclusiveMin: 0 }
	},
	resistanceLatticeM: {
		value: 500,
		unit: 'm',
		meaning: 'Spacing of seeded erodibility samples',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	erodibilityMin: {
		value: 0.85,
		unit: 'ratio',
		meaning: 'Low end of seeded erodibility',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	erodibilityMax: {
		value: 1,
		unit: 'ratio',
		meaning: 'High end of seeded erodibility',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	bendProbeM: {
		value: 650,
		unit: 'm',
		meaning: 'Half span for comparing valley curvature',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	outerBankBlendShare: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Outer-bank transition width relative to the inner bank',
		principle: 'MAT-2',
		bounds: { exclusiveMin: 0, max: 1 }
	},
	groundSlopeProbeM: {
		value: 2.5,
		unit: 'm',
		meaning: 'Half span for point slope readings',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	}
});

export const defaults = settingValues(settings);
