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
		value: 0.25,
		unit: 'ratio',
		meaning: 'Width of a starter courtyard wing relative to the buildable site span',
		rationale: 'Keeps a clear central court between wings',
		bounds: { exclusiveMin: 0, exclusiveMax: 0.5 }
	},
	towerShaftWidthRangeRatio: {
		value: [0.6, 0.75],
		unit: 'ratio',
		meaning: 'Range of shaft widths relative to the starter tower base',
		rationale: 'Leaves a visible shoulder on the base in every variation',
		bounds: { exclusiveMin: 0, max: 1 }
	},
	towerShaftDepthRatio: {
		value: 0.7,
		unit: 'ratio',
		meaning: 'Depth of the starter tower shaft relative to its base',
		rationale: 'Forms a continuous terrace on the base',
		bounds: { exclusiveMin: 0, max: 1 }
	}
});
