import { defineSettings } from '../setting';

export const dressSettings = defineSettings({
	roofSkinLoadKNPerM2: {
		value: 0.6,
		unit: 'kN/m²',
		meaning: 'Downward load per square meter of exposed house roof skin',
		rationale: 'Represents lightweight roof cladding before adding authored finishes',
		bounds: { exclusiveMin: 0 }
	},
	courtTreePlanM: {
		value: 3,
		unit: 'm',
		meaning: 'Width of the minimum clear plan reserved for a court tree',
		rationale: 'Keeps the crown away from adjoining walls and trees',
		bounds: { exclusiveMin: 0 }
	},
	explicitRoofRiseRatio: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Roof rise per story height when an explicit roof replaces a flat default',
		rationale: 'Gives authored roofs visible rise without requiring a second option',
		bounds: { exclusiveMin: 0 }
	}
});

export const typologySettings = defineSettings({
	courtyardWingWidthRatio: {
		value: 0.2,
		unit: 'ratio',
		meaning: 'Width of a courtyard wing relative to the buildable site span',
		principle: 'FORM-1',
		bounds: { exclusiveMin: 0, exclusiveMax: 0.5 }
	},
	courtyardWingDepthRatio: {
		value: 0.28,
		unit: 'ratio',
		meaning: 'Depth of either wing along the court',
		principle: 'FORM-1',
		bounds: { exclusiveMin: 0, exclusiveMax: 0.5 }
	},
	courtyardWestWingOffsetRatio: {
		value: [0.23, 0],
		unit: 'ratio',
		meaning: 'Center of the near wing, allowing access across the open court',
		principle: 'FORM-1'
	},
	courtyardEastWingOffsetRatio: {
		value: [0.37, -0.32],
		unit: 'ratio',
		meaning: 'Center of the far wing on the opposite end of the court',
		principle: 'FORM-1'
	},
	courtyardCoreOffsetRatio: {
		value: [0.33, 0.32],
		unit: 'ratio',
		meaning: 'Center of the service core at the north end of the court',
		principle: 'FORM-1'
	},
	courtyardCoreWidthRangeRatio: {
		value: [0.22, 0.28],
		unit: 'ratio',
		meaning: 'Service core widths leave the central court open',
		principle: 'FORM-1'
	},
	rowSetbackRangeRatio: {
		value: [0.035, 0.07],
		unit: 'ratio',
		meaning: 'Inset of the upper row stories relative to its shorter side',
		principle: 'FORM-1'
	},
	towerShaftDepthRatio: {
		value: 0.7,
		unit: 'ratio',
		meaning: 'Depth of the tower shaft relative to its base',
		rationale: 'Forms a continuous terrace on the base in every variation',
		bounds: { exclusiveMin: 0, max: 1 }
	},
	towerTwistRangeRad: {
		value: [0, 0.4],
		unit: 'rad',
		meaning: 'Total angular travel of the tower shaft across its stories',
		principle: 'FORM-2'
	},
	hallDepthRatio: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Depth of the unobstructed hall relative to the available site',
		principle: 'FORM-1',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	hallCoreWidthRangeRatio: {
		value: [0.25, 0.38],
		unit: 'ratio',
		meaning: 'Service flank width relative to the length of the hall',
		principle: 'FORM-1'
	}
});
