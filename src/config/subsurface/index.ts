import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	surveyDepthM: {
		value: 50,
		unit: 'm',
		meaning: 'Total surveyed depth below local terrain elevation',
		principle: 'GRID-9'
	},
	soilThicknessM: {
		value: [0.45, 1.15, 2.4, 3.2, 4.5],
		unit: 'm',
		meaning:
			'Nominal thicknesses of deposits above the bedrock that fills the remaining survey depth',
		rationale:
			'Keeps shallow deposits, sedimentary rock and deep bedrock legible at building scale.'
	},
	soilThicknessVariation: {
		value: [0.85, 1.15],
		unit: 'ratio',
		meaning: 'Seeded multiplier range for layer thickness',
		rationale: 'Varies deposits while preserving their order.'
	},
	soilBearingKpa: {
		value: [55, 85, 145, 300, 1800, 6500],
		unit: 'kPa',
		meaning: 'Nominal bearing capacities from humus to bedrock',
		rationale: 'Distinguishes weak soils, granular soils and competent rock in the game model.'
	},
	soilPermeabilityMPerS: {
		value: [0.00005, 0.00001, 0.0000001, 0.001, 0.000001, 0.00000001],
		unit: 'm/s',
		meaning: 'Nominal permeability from humus to bedrock',
		rationale: 'Distinguishes draining granular soil from clay and intact rock.'
	},
	groundwaterDepthM: {
		value: [1.4, 2.6],
		unit: 'm',
		meaning: 'Default groundwater depth below the reference terrain elevation',
		principle: 'CITY-10'
	},
	terrainSectionStepLimit: {
		value: 256,
		unit: 'treads',
		meaning: 'Maximum terrace intervals queried in a single section',
		rationale: 'Bounds the work of clipping a section into linear grade segments.'
	},
	terraceRiseM: {
		value: 1.2,
		unit: 'm',
		meaning: 'Rise between successive terraces',
		rationale: 'Makes terraces distinct at architectural scale.'
	},
	terraceRampFraction: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Fraction of each terrace interval occupied by the ramp',
		rationale: 'Keeps the ground height continuous between treads.'
	},
	wetBearingFactor: {
		value: 0.62,
		unit: 'ratio',
		meaning: 'Shallow bearing capacity multiplier when the footing reaches groundwater',
		rationale: 'Models reduced bearing in saturated near-surface deposits.'
	},
	exposedFootingReliefM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Maximum ground relief across an exposed shallow footing',
		principle: 'FORM-8'
	},
	pileWidthFraction: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Fraction of the smaller pad span reserved for pile width',
		rationale: 'Keeps the pile within the supported footing footprint.'
	},
	pileSocketM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Minimum pile or root-core embedment into competent rock',
		principle: 'FORM-8'
	},
	energyDepthBandM: {
		value: [0.5, 3.2],
		unit: 'm',
		meaning: 'Minimum and maximum burial depths for the full energy main envelope',
		principle: 'CITY-10'
	},
	waterDepthBandM: {
		value: [0.9, 5],
		unit: 'm',
		meaning: 'Minimum and maximum burial depths for the full water main envelope',
		principle: 'CITY-10'
	},
	drainageDepthBandM: {
		value: [1.4, 7],
		unit: 'm',
		meaning: 'Minimum and maximum burial depths for the full drainage main envelope',
		principle: 'CITY-10'
	},
	probeSpacingM: {
		value: 3,
		unit: 'm',
		meaning: 'Minimum geothermal borehole axis separation',
		rationale: 'Reserves independent rock around adjacent vertical heat exchange bores.'
	},
	serviceRadialSegments: {
		value: 10,
		unit: 'sides',
		meaning: 'Circular profile resolution for cutaway utility stock',
		rationale: 'Keeps small service runs readable in section without dense mesh stock.'
	},
	serviceClearanceM: {
		value: 0.2,
		unit: 'm',
		meaning: 'Default separation between underground services and occupied structures',
		principle: 'CITY-10'
	},
	clearanceEpsilonM: {
		value: 0.000001,
		unit: 'm',
		meaning: 'Extra offset on a clearance waypoint',
		rationale: 'Keeps rounded corner coordinates strictly outside inclusive exclusion bounds.'
	},
	remainsPlanFraction: {
		value: [0.27, 0.48],
		unit: 'ratio',
		meaning: 'Occupied fraction of the available plan width and depth for buried remains',
		principle: 'GROW-6'
	},
	remainsAgeTicks: {
		value: [20, 90],
		unit: 'ticks',
		meaning: 'Age range of cultural stock at the first surveyed phase',
		principle: 'GROW-6'
	},
	remainsWallDepthRatio: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Buried wall width relative to its surveyed plan depth',
		principle: 'GROW-6'
	},
	remainsLayerMargin: {
		value: 0.15,
		unit: 'ratio',
		meaning: 'Clearance from the top and bottom of the cultural layer for buried remains',
		principle: 'GROW-6'
	}
});

export const defaults = settingValues(settings);
