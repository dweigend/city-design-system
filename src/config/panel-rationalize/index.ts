import { defineSettings, settingValues } from '../setting';

/** Default compatibility limits for the panel archetype inventory. */
export const settings = defineSettings({
	lengthToleranceM: {
		value: 0.01,
		unit: 'm',
		meaning: 'Inclusive edge-length and opening placement tolerance',
		rationale: 'Groups near-identical panels at centimeter scale while retaining distinct openings.'
	},
	angleToleranceRad: {
		value: 0.01,
		unit: 'rad',
		meaning: 'Inclusive interior-angle deviation at corresponding corners',
		rationale: 'Keeps folds and tapers distinct when their corner angles differ visibly.'
	},
	maxArchetypes: {
		value: 32,
		unit: 'archetypes',
		meaning: 'Maximum number of representatives in the inventory',
		principle: 'FORM-16'
	}
});

/** Numeric defaults read by the owning panel-rationalize module. */
export const defaults = settingValues(settings);
