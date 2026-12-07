import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	constraintStepLimit: {
		value: 100000,
		unit: 'steps',
		meaning: 'Default cumulative limit for one constraint solve',
		rationale: 'Caps total search work in discrete steps (PD-12).'
	},
	constraintSliceSteps: {
		value: 1024,
		unit: 'steps per call',
		meaning: 'Default maximum work in a solver call',
		rationale: 'Returns control at a fixed work boundary (PD-12).'
	},
	constraintMaxBacktrackingDepth: {
		value: 256,
		unit: 'decisions',
		meaning: 'Default maximum number of unresolved decisions on the backtracking stack',
		rationale: 'Bounds the number of domain snapshots retained by one solve.'
	},
	constraintTieEpsilon: {
		value: 1e-12,
		unit: 'ratio',
		meaning: 'Relative tolerance for entropy and field-score ties',
		rationale: 'Applies stable ID order to scores that differ only by floating-point noise (PD-7).'
	},
	constraintDefaultPlacementCount: {
		value: 1,
		unit: 'modules',
		meaning: 'Default number of new modules requested from port assembly',
		rationale: 'A caller can request a single attachment using the same API as a multi-module run.'
	}
});

export const defaults = settingValues(settings);
