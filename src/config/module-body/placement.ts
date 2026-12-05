import { defineSettings } from '../setting';

export const placementSettings = defineSettings({
	bodyFillDefault: {
		value: 1,
		unit: 'ratio',
		meaning: 'Default body extent along each local axis',
		principle: 'GRID-7'
	},
	bodyFillMin: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Minimum body fill offered in the inspector',
		rationale: 'Keeps a readable body within the smallest typical study bay.'
	},
	bodyFillStep: {
		value: 0.05,
		unit: 'ratio',
		meaning: 'Body fill adjustment per inspector step',
		rationale: 'Makes small gaps visible at the study scale.'
	},
	bodySetbackDefaultM: {
		value: 0,
		unit: 'm',
		meaning: 'Default additional inset from the body sides',
		principle: 'GRID-7'
	},
	bodySetbackMaxM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Maximum additional setback offered in the inspector',
		rationale: 'Preserves room for a body at half fill in a typical study bay.'
	},
	bodySetbackStepM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Additional setback adjustment per inspector step',
		rationale: 'Lets the reader compare narrow side gaps.'
	},
	bodyRoundFacetCount: {
		value: 12,
		unit: 'count',
		meaning: 'Side faces on the faceted round body profile',
		rationale: 'Keeps flat faces facing the four plan axes for docking on box slots.'
	},
	bodyPlacementToleranceM: {
		value: 0.00001,
		unit: 'm',
		meaning: 'Tolerance for face planarity, inset and slot containment',
		rationale: 'Absorbs corner-solve residuals while detecting collapsed or crossed faces.'
	}
});
