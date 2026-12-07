import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	organicTerrainGrade: {
		value: [0.09, 0.02],
		unit: 'ratio',
		meaning: 'Default metric terrain gradient for a new subsurface graph node',
		rationale: 'Makes terrain height change when selecting a slope or terrace.'
	},
	rootBandDepthM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Default maximum depth of vegetation centerlines below local grade',
		principle: 'GROW-9'
	},
	rootClearanceM: {
		value: 0.12,
		unit: 'm',
		meaning: 'Minimum positive clearance from subterranean solids',
		principle: 'GROW-9'
	},
	rootDeflectionsRad: {
		value: [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65, 2.45, -2.45],
		unit: 'rad',
		meaning: 'Ordered attempts to steer a blocked root around a solid',
		principle: 'GROW-9'
	},
	rootRetriesScale: {
		value: [1, 0.65, 0.35],
		unit: 'ratio',
		meaning: 'Ordered root lengths tried before pruning a blocked branch',
		principle: 'GROW-9'
	},
	rootSectionSides: {
		value: 12,
		unit: 'sides',
		meaning: 'Profile resolution of a root or canopy mesh',
		principle: 'GROW-9'
	},
	rootCoreMinimumRadiusM: {
		value: 0.12,
		unit: 'm',
		meaning: 'Minimum readable structural root radius',
		principle: 'FORM-8'
	},
	rootCoreCompressionKpa: {
		value: 650,
		unit: 'kPa',
		meaning: 'Nominal compression limit for structural roots',
		principle: 'FORM-8'
	},
	rootCoreSocketM: {
		value: 0.4,
		unit: 'm',
		meaning: 'Embedment of a root core into competent rock',
		principle: 'FORM-8'
	},
	rootCoreButtressRatio: {
		value: 1.6,
		unit: 'ratio',
		meaning: 'Expansion of the root core section in soil at its buttress',
		principle: 'FORM-8'
	},
	surfacePatchSpacingM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Nominal spacing of roof and facade colonization sites',
		principle: 'CITY-10'
	},
	surfaceSampleLimit: {
		value: 10000,
		unit: 'samples',
		meaning: 'Maximum candidate surface lattice sites per face',
		rationale: 'Bounds the authored face sampling workload independently of walk steps.'
	},
	organicFootingPressureKpa: {
		value: 160,
		unit: 'kPa',
		meaning: 'Nominal pressure on an addressed footing without a supplied gravity load',
		principle: 'FORM-8'
	},
	organicBudget: {
		value: 24,
		unit: 'steps',
		meaning: 'Default authored frontier work budget',
		principle: 'GROW-1'
	},
	organicBudgetMaximum: {
		value: 100000,
		unit: 'steps',
		meaning: 'Maximum authored frontier work budget',
		rationale: 'Bounds serial work and continuation size.'
	},
	organicSubdivisionRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Default split between daughter volume shares',
		principle: 'GROW-1'
	},
	organicSproutRadiusM: {
		value: 1.1,
		unit: 'm',
		meaning: 'Default phyllotaxis radial scale',
		principle: 'FORM-8'
	},
	organicSproutRiseM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Default rise per phyllotaxis frontier placement',
		principle: 'FORM-8'
	},
	organicReachLengthM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Default length of an upward phototropic shoot',
		principle: 'GROW-9'
	},
	organicDamageThreshold: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Damage at which stock can enter the recovery reserve',
		principle: 'GROW-2'
	},
	organicNutrientYield: {
		value: 0.3,
		unit: 'kg/m³',
		meaning: 'Nutrients credited per recovered cubic metre of aged stock',
		principle: 'GROW-2'
	}
});

export const defaults = settingValues(settings);
