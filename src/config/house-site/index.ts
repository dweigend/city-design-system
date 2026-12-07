import { defineSettings, settingValues } from '../setting';

/** Settings of placing a house on a city parcel. */
export const settings = defineSettings({
	cityHouseHeightM: {
		value: 14,
		unit: 'm',
		meaning: 'Nominal stock house height before filling the occupied profile',
		principle: 'CITY-17'
	},
	cityHouseWidthM: {
		value: 28,
		unit: 'm',
		meaning: 'Nominal width of stock house cells',
		principle: 'CITY-17'
	},
	cityHouseComplexityRatio: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Stock house occupancy variation',
		principle: 'CITY-17'
	},
	publicStoreyHeightM: {
		value: 4.2,
		unit: 'm',
		meaning: 'Clearer vertical proportion for the taller hall in a mixed-use pair of storeys',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-1'
	},
	groundToleranceM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Allowed vertical difference between house access or a foundation and sampled terrain',
		bounds: { min: 0 },
		rationale: 'At most one kerb height before a vertical gap needs a modeled connection.'
	},
	cornerSineRatio: {
		value: 0.26,
		unit: 'ratio',
		meaning:
			'Sine of the smallest turn between the frontage and another lane edge that makes a parcel a block corner (about 15°)',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	}
});

/** Frozen defaults consumed by the owning module. */
export const defaults = settingValues(settings);
