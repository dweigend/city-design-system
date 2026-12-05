import { defineSettings, settingValues } from '../setting';

/** Bounds on the work requested by the core growth operation. */
export const settings = defineSettings({
	foundationDepthM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Thickness of the bearing pad beneath the lowest occupied storey',
		principle: 'FORM-14',
		rationale: 'The pad reads as a compact foundation beside a full-height basement.'
	},
	columnFootingWidthM: {
		value: 1.2,
		unit: 'm',
		meaning: 'Side length of a pad carrying an exposed frame foot',
		principle: 'FORM-8',
		rationale: 'Distinguishes an individual bearing pad from the continuous ground footprint.'
	},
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

/** Compact bearing pad below the lowest addressed storey, in meters (FORM-14). */
export const { columnFootingWidthM, foundationDepthM } = settingValues(settings);
