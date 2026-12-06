import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	skewGain: {
		value: 2,
		unit: 'ratio',
		meaning: 'Curvature gain in the cross-channel bed profile',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	maxSkew: {
		value: 0.85,
		unit: 'ratio',
		meaning: 'Maximum bed asymmetry',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	barRiseM: {
		value: 1.8,
		unit: 'm',
		meaning: 'Mature point bar elevation above the water at departure',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	barBuildYears: {
		value: 260,
		unit: 'yr',
		meaning: 'Time for a point bar to reach full elevation',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	scrollIntervalYears: {
		value: 130,
		unit: 'yr',
		meaning: 'Additional settling time for long-lived scroll relief',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	scrollRiseM: {
		value: 0.48,
		unit: 'm',
		meaning: 'Maximum additional rise from settled scroll relief',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	scrollMinimumSpacingCells: {
		value: 1.5,
		unit: 'cells',
		meaning: 'Scroll spacing at which the additional rise becomes fully visible',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	oxbowFillYears: {
		value: 600,
		unit: 'yr',
		meaning: 'Time for the deepest mid-loop sediment to reach scar grade',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	plugShare: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Fraction of fill time at a cutoff neck',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	scarDepthM: {
		value: 0.55,
		unit: 'm',
		meaning: 'Dry scar depth below the mature floodplain',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	humusDepthM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Mature humus cap above fresh alluvium',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	},
	incisionMPerYear: {
		value: 0,
		unit: 'm/yr',
		meaning: 'Rate of reference water level decline',
		rationale: 'Forecast model calibration',
		bounds: { min: 0 }
	}
});

export const defaults = settingValues(settings);
