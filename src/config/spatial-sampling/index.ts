import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	powerSamplingCandidateCount: {
		value: 64,
		unit: 'samples / site',
		meaning: 'Number of bounding-box darts tested for each requested site',
		bounds: { min: 1 },
		rationale: 'Balances best-candidate separation with bounded search on narrow parcels.'
	},
	spectreMaxDepth: {
		value: 7,
		unit: 'substitutions',
		meaning: 'Default and maximum number of Spectre substitution generations',
		bounds: { min: 0 },
		rationale: 'Bounds the work and keeps the integer lattice coordinates small.'
	}
});

/** Frozen defaults consumed by the spatial sampling module. */
export const defaults = settingValues(settings);
