import { defineSettings, settingValues } from '../setting';

/** Bounds on the work requested by the core growth operation. */
export const settings = defineSettings({
	minSteps: {
		value: 0,
		unit: 'count',
		meaning: 'Smallest number of growth steps',
		rationale: 'Zero steps passes the manual occupancy through.'
	},
	maxSteps: {
		value: 32,
		unit: 'count',
		meaning: 'Largest number of growth steps along the core',
		rationale: 'Covers the sandbox tower range with one step per storey.'
	}
});

const { minSteps, maxSteps } = settingValues(settings);
export const growthStepRange = Object.freeze({ min: minSteps, max: maxSteps });
