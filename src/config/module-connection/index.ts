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
	apertureToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Allowed offset between a gangway deck edge and its port aperture',
		rationale: 'Preserves the fit of decks that meet slightly uneven openings.'
	}
});

export const defaults = settingValues(settings);
