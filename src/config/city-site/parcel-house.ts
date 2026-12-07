import { defineSettings } from '../setting';

export const parcelHouseSettings = defineSettings({
	stockHouseHeightM: {
		value: 14,
		unit: 'm',
		meaning: 'Nominal stock house height before filling the occupied profile',
		principle: 'CITY-17'
	},
	stockHouseWidthM: {
		value: 28,
		unit: 'm',
		meaning: 'Nominal width of stock house cells',
		principle: 'CITY-17'
	},
	stockHouseComplexityRatio: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Stock house occupancy variation',
		principle: 'CITY-17'
	},
	townHallStoreyHeightM: {
		value: 4.2,
		unit: 'm',
		meaning: 'Clearer vertical proportion for the taller hall in a mixed-use pair of storeys',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-1'
	},
	parcelEavesToleranceStoreys: {
		value: 1,
		unit: 'storeys',
		meaning: 'Largest seeded drop of a calm house below the requested frontage height',
		bounds: { min: 0 },
		principle: 'FORM-2'
	},
	parcelLargeHouseStoreys: {
		value: 2,
		unit: 'storeys',
		meaning: 'Maximum built storeys of a large sandbox house below its roof figure',
		bounds: { min: 1 },
		principle: 'FORM-1'
	},
	parcelRearDropRatio: {
		value: 0.75,
		unit: 'ratio',
		meaning: 'Share of the height above the first storey lost at the rear at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1'
	},
	parcelCourtStepComplexityRatio: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Complexity from which court-facing cells step down',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1'
	},
	parcelCourtStepStoreys: {
		value: 1,
		unit: 'storeys',
		meaning: 'Storeys removed from a court-facing cell when it steps down',
		bounds: { min: 0 },
		principle: 'FORM-1'
	},
	parcelJitterComplexityRatio: {
		value: 0.55,
		unit: 'ratio',
		meaning: 'Complexity from which seeded cells rise or fall',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	parcelJitterShareRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Share of cells that rise or fall at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	parcelMemphisRearDropRatio: {
		value: 0.2,
		unit: 'ratio',
		meaning: 'Rear height loss of a Memphis house at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	parcelMemphisJitterShareRatio: {
		value: 0.95,
		unit: 'ratio',
		meaning: 'Share of Memphis cells that rise or fall at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	parcelMemphisJitterStoreys: {
		value: 2,
		unit: 'storeys',
		meaning: 'Largest rise or fall of one Memphis cell',
		bounds: { min: 1 },
		principle: 'FORM-2'
	},
	parcelArchigramJitterShareRatio: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Share of Archigram cells that rise or fall at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-3'
	},
	parcelArchigramGroundOpenRatio: {
		value: 1,
		unit: 'ratio',
		meaning: 'Share of Archigram wings of at least two storeys standing above open ground',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-3'
	},
	parcelOrganicRearDropRatio: {
		value: 1,
		unit: 'ratio',
		meaning: 'Rear height loss of an Organic house at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1'
	},
	parcelOrganicJitterShareRatio: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Share of Organic cells that rise or fall at maximum complexity',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1'
	}
});
