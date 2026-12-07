import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	sliderValueFractionDigits: {
		value: 6,
		unit: 'decimal digits',
		meaning: 'Maximum visible decimal places in slider values',
		rationale: 'Shows fine increments while suppressing floating-point tails.'
	},
	maxDiscreteSteps: {
		value: 4096,
		unit: 'steps',
		meaning: 'Maximum number of explicit schema step stops built for a slider',
		rationale:
			'Wide ranges use coarse pointer stops and arithmetic keyboard steps to bound allocation.'
	}
});

export const defaults = settingValues(settings);
