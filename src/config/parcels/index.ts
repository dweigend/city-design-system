import { defineSettings, joinSettings, settingValues } from '../setting';

const legacySettings = defineSettings({
	detachedTargetM2: {
		value: 450,
		unit: 'm²',
		meaning: 'Target area of a detached holding.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	perimeterTargetM2: {
		value: 320,
		unit: 'm²',
		meaning: 'Target area of a perimeter holding.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	centerTargetM2: {
		value: 1500,
		unit: 'm²',
		meaning: 'Target area of a center holding.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	detachedMinimumM2: {
		value: 180,
		unit: 'm²',
		meaning: 'Smallest child in a detached frontage split.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	perimeterMinimumM2: {
		value: 100,
		unit: 'm²',
		meaning: 'Smallest child in a perimeter frontage split.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	centerMinimumM2: {
		value: 500,
		unit: 'm²',
		meaning: 'Smallest child in a center frontage split.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	minimumFrontageM: {
		value: 3,
		unit: 'm',
		meaning: 'Minimum uninterrupted lane contact for a holding entrance.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	courtInsetM: {
		value: 12,
		unit: 'm',
		meaning: 'Inward offset for a public perimeter court.',
		principle: 'CITY-15',
		bounds: { exclusiveMin: 0 }
	},
	passageWidthM: {
		value: 3,
		unit: 'm',
		meaning: 'Clear width of a public court entrance.',
		principle: 'CITY-4',
		bounds: { exclusiveMin: 0 }
	},
	mergeShareRatio: {
		value: 0.08,
		unit: 'ratio',
		meaning: 'Ceiling on merged pair area as a share of eligible ground.',
		principle: 'CITY-16',
		bounds: { min: 0, max: 1 }
	},
	mergeGradeRatio: {
		value: 0.1,
		unit: 'ratio',
		meaning: 'Maximum grade on either member perimeter of a merged pair.',
		principle: 'CITY-16',
		bounds: { min: 0, max: 1 }
	},
	linearToleranceM: {
		value: 0.000001,
		unit: 'm',
		meaning: 'Contact tolerance for independently constructed plan segments.',
		rationale: 'Allows roundoff in polygon intersections at the city extent.',
		bounds: { exclusiveMin: 0 }
	},
	areaToleranceM2: {
		value: 0.01,
		unit: 'm²',
		meaning: 'Absolute floor of block accounting tolerance.',
		rationale: 'A square decimeter is below the scale of any plan feature.',
		bounds: { exclusiveMin: 0 }
	},
	relativeAreaToleranceRatio: {
		value: 1e-8,
		unit: 'ratio',
		meaning: 'Area accounting tolerance relative to gross dry area.',
		rationale: 'Scales the area error bound for unusually large input blocks.',
		bounds: { exclusiveMin: 0 }
	}
});

export const parcelSettings = settingValues(legacySettings);

/** Numerical and work limits of the dimensioned plan revision. */
const subdivisionSettings = defineSettings({
	quantumM: {
		value: 1e-8,
		unit: 'm',
		meaning: 'Block-local coordinate lattice.',
		rationale: 'Bounds rounding drift before partition acceptance.'
	},
	maxBlockExtentM: {
		value: 2000,
		unit: 'm',
		meaning: 'Maximum extent per block axis.',
		rationale: 'Bounds coordinates passed to Path64.'
	},
	partitionAreaToleranceM2: {
		value: 1e-4,
		unit: 'm²',
		meaning: 'Absolute conservation tolerance for the dimensioned revision.',
		rationale: 'Detects escaped and uncovered ground independently.'
	},
	overlapToleranceM2: {
		value: 1e-6,
		unit: 'm²',
		meaning: 'Maximum overlap between any two parts.',
		rationale: 'Keeps private lots and remainder mutually exclusive.'
	},
	partitionMinimumEdgeM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Minimum published interval length.',
		rationale: 'Avoids slivers and nearly coincident topology.'
	},
	laneToleranceM: {
		value: 0.001,
		unit: 'm',
		meaning: 'Maximum lane contact error.',
		principle: 'CITY-15'
	},
	areaVariationMax: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Maximum sample coefficient of variation in lot area.',
		rationale: 'Measures dimensional consistency within a tier.'
	},
	widthVariationMax: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Maximum sample coefficient of variation in primary frontage.',
		rationale: 'Measures dimensional consistency within a tier.'
	},
	maxCandidates: {
		value: 96,
		unit: 'count',
		meaning: 'Maximum candidate splits or field attempts per net component.',
		rationale: 'Bounds search independent of hardware.'
	},
	fitStations: {
		value: 8,
		unit: 'count',
		meaning: 'Frontage grid resolution and depth refinement steps for fitted rectangles.',
		rationale: 'Bounds the work of the fit witness search.'
	},
	storeysPerScaleStep: {
		value: 4,
		unit: 'storeys',
		meaning: 'Planned stack increment per linear scale step.',
		principle: 'CITY-15'
	},
	maximumTierScale: {
		value: 2,
		unit: 'ratio',
		meaning: 'Largest frontage and depth multiplier in the two calibrated tier bands.',
		principle: 'CITY-15'
	},
	widthMinM: {
		value: 8,
		unit: 'm',
		meaning: 'Calibration minimum frontage.',
		principle: 'CITY-15'
	},
	widthMaxM: {
		value: 14,
		unit: 'm',
		meaning: 'Calibration maximum frontage.',
		principle: 'CITY-15'
	},
	depthMinM: { value: 14, unit: 'm', meaning: 'Calibration minimum depth.', principle: 'CITY-15' },
	depthMaxM: { value: 22, unit: 'm', meaning: 'Calibration maximum depth.', principle: 'CITY-15' },
	areaMinM2: {
		value: 120,
		unit: 'm²',
		meaning: 'Calibration minimum lot area.',
		principle: 'CITY-15'
	},
	areaMaxM2: {
		value: 280,
		unit: 'm²',
		meaning: 'Calibration maximum lot area.',
		principle: 'CITY-15'
	},
	aspectMax: {
		value: 4,
		unit: 'ratio',
		meaning: 'Maximum minimum-area box aspect.',
		rationale: 'Bounds stretched holdings.'
	},
	doorWidthM: {
		value: 2,
		unit: 'm',
		meaning: 'Minimum width of the planned entrance and approach.',
		principle: 'CITY-4'
	},
	setbackM: {
		value: 1,
		unit: 'm',
		meaning: 'Detached fit witness setback on all sides.',
		principle: 'FORM-9'
	}
});

const subdivisionDefaults = settingValues(subdivisionSettings);
export const parcelSubdivisionPolicy = Object.freeze({
	...subdivisionDefaults,
	areaToleranceM2: subdivisionDefaults.partitionAreaToleranceM2,
	minimumEdgeM: subdivisionDefaults.partitionMinimumEdgeM
});

const institutionalSettings = defineSettings({
	institutionalWidthMinM: {
		value: 8,
		unit: 'm',
		meaning: 'Minimum entrance frontage on a single institutional holding.',
		principle: 'CITY-16'
	},
	institutionalWidthMaxM: {
		value: 120,
		unit: 'm',
		meaning: 'Maximum frontage on a single institutional holding.',
		principle: 'CITY-16'
	},
	institutionalDepthMinM: {
		value: 14,
		unit: 'm',
		meaning: 'Minimum usable institutional depth.',
		principle: 'CITY-16'
	},
	institutionalDepthMaxM: {
		value: 120,
		unit: 'm',
		meaning: 'Maximum institutional holding depth.',
		principle: 'CITY-16'
	},
	institutionalAreaMinM2: {
		value: 120,
		unit: 'm²',
		meaning: 'Minimum institutional holding area.',
		principle: 'CITY-16'
	},
	institutionalAreaMaxM2: {
		value: 12000,
		unit: 'm²',
		meaning: 'Maximum institutional holding area.',
		principle: 'CITY-16'
	}
});

const institutionalDefaults = settingValues(institutionalSettings);
export const institutionalParcelSettings = Object.freeze({
	widthMinM: institutionalDefaults.institutionalWidthMinM,
	widthMaxM: institutionalDefaults.institutionalWidthMaxM,
	depthMinM: institutionalDefaults.institutionalDepthMinM,
	depthMaxM: institutionalDefaults.institutionalDepthMaxM,
	areaMinM2: institutionalDefaults.institutionalAreaMinM2,
	areaMaxM2: institutionalDefaults.institutionalAreaMaxM2
});

export const settings = joinSettings(legacySettings, subdivisionSettings, institutionalSettings);

/** Program ordering for the dimensioned shadow plan. */
export const parcelPrograms = {
	detached: { mode: 'obb', allowDowngrade: true, allowCourt: false },
	block: { mode: 'frontage-strip', allowDowngrade: true, allowCourt: true },
	center: { mode: 'frontage-strip', allowDowngrade: false, allowCourt: true },
	hall: { mode: 'single', allowDowngrade: false, allowCourt: false }
} as const;
