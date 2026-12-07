import { defineSettings, joinSettings, settingValues } from '../setting';

const skin = defineSettings({
	fieldPlaneToleranceM: {
		value: 1e-8,
		unit: 'm',
		meaning: 'Maximum projection roundoff at a planar dress face or rectangular opening corner',
		bounds: { exclusiveMin: 0 },
		rationale:
			'Keeps rectangular cuts valid under rigid rotation without replacing polygonal holes.'
	},
	parapetHeightM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Height of the parapet rim above a flat roof',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-13',
		rationale: 'A rim that reads at block distance and still lets the flat roof tone show.'
	},
	rimWidthM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Width of the parapet rim, inside the wall line',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-13'
	},
	entranceCanopySizeM: {
		value: [2.6, 1.3, 0.22],
		unit: 'm',
		meaning: 'Width, projection and thickness of the entrance canopy, the accent of a house',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-10'
	},
	entranceCanopyHeightM: {
		value: 2.8,
		unit: 'm',
		meaning: 'Height of the canopy underside above the entrance floor',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-10'
	},
	windowPitchM: {
		value: 5,
		unit: 'm',
		meaning: 'Wall length per opening along an exposed side',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-12'
	},
	windowWidthM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Width of an upper-storey opening',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	windowHeightM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Height of an upper-storey opening',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	windowSillM: {
		value: 0.9,
		unit: 'm',
		meaning: 'Sill height of an upper-storey opening above its floor',
		bounds: { min: 0 },
		principle: 'FORM-3'
	},
	groundOpeningHeightM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Height of a ground-storey opening, standing on the floor',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	openingDepthM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Thickness of the dark back of an opening, centred on the wall plane',
		bounds: { exclusiveMin: 0 },
		rationale: 'Thin enough to read as a pane, thick enough to avoid depth fighting with the wall.'
	}
});

type Unit = 'm' | 'ratio' | 'count';
const s = (value: number, unit: Unit, meaning: string, principle: string) => ({
	value,
	unit,
	meaning,
	principle,
	bounds: unit === 'count' ? { min: 1 } : { min: 0 }
});

const profiles = defineSettings({
	memphisInsetM: s(0.45, 'm', 'Gap kept between a Memphis solid and its cell sides', 'FORM-2'),
	memphisStackShareRatio: s(
		0.7,
		'ratio',
		'Share of Memphis runs split into two stacked, offset solids',
		'FORM-2'
	),
	memphisStackInsetM: s(
		1.4,
		'm',
		'Extra inset of the upper solid of a split Memphis run',
		'FORM-2'
	),
	memphisRoofRiseRatio: s(
		0.95,
		'ratio',
		'Height of a Memphis roof solid as a share of one storey',
		'FORM-2'
	),
	memphisOpeningPitchM: s(7, 'm', 'Wall length per Memphis figure opening', 'FORM-2'),
	memphisOpeningShareRatio: s(
		0.3,
		'ratio',
		'Share of exposed Memphis wall storeys that carry a figure',
		'FORM-2'
	),
	memphisOpeningSizeM: s(0.95, 'm', 'Radius of a Memphis figure opening', 'FORM-2'),
	archigramCapsuleShareRatio: s(
		0.62,
		'ratio',
		'Share of framed Archigram cell storeys holding a capsule',
		'FORM-3'
	),
	archigramCapsuleInsetM: s(
		0.7,
		'm',
		'Gap between an Archigram capsule and its cell sides',
		'FORM-3'
	),
	archigramCapsuleGapM: s(0.45, 'm', 'Vertical clearance of a capsule within its storey', 'FORM-3'),
	archigramOpeningPitchM: s(2.6, 'm', 'Capsule wall length per porthole', 'FORM-3'),
	archigramOpeningShareRatio: s(
		0.8,
		'ratio',
		'Share of exposed capsule sides that carry a porthole',
		'FORM-3'
	),
	archigramOpeningSizeM: s(0.42, 'm', 'Porthole radius', 'FORM-3'),
	organicInsetM: s(0.12, 'm', 'Gap kept between an organic pod and its cell sides', 'FORM-1'),
	organicRoundShareRatio: s(
		0.72,
		'ratio',
		'Corner radius of an organic pod as a share of its cell inradius',
		'FORM-1'
	),
	organicRoofRiseRatio: s(
		0.75,
		'ratio',
		'Height of an organic dome as a share of one storey',
		'FORM-1'
	),
	organicOpeningPitchM: s(4.6, 'm', 'Wall length per round organic opening', 'FORM-2'),
	organicOpeningShareRatio: s(
		0.55,
		'ratio',
		'Share of exposed organic wall storeys that carry an opening',
		'FORM-2'
	),
	organicOpeningSizeM: s(0.8, 'm', 'Radius of a round organic opening', 'FORM-2'),
	organicTreeShareRatio: s(
		0.75,
		'ratio',
		'Share of court cells holding a tree at complexity 1',
		'FORM-8'
	),
	organicPlanterM: s(0.55, 'm', 'Width and height of a planted terrace edge', 'FORM-8'),
	curveSegments: s(
		16,
		'count',
		'Segments of a full circle in rounded fills, domes and figures',
		'FORM-2'
	),
	domeRings: s(4, 'count', 'Rings of a dome between its base and apex', 'FORM-2'),
	roundBlockShareRatio: s(
		0.92,
		'ratio',
		'Corner radius of a round primitive as a share of its cell inradius',
		'FORM-2'
	),
	chamferShareRatio: s(
		0.4,
		'ratio',
		'Chamfer of a cut primitive as a share of its cell inradius',
		'FORM-2'
	),
	wedgeLowRatio: s(
		0.12,
		'ratio',
		'Low edge of a mono-pitch wedge as a share of its rise',
		'FORM-2'
	),
	figureDepthM: s(0.16, 'm', 'Thickness of an opening figure, centred on its wall', 'FORM-3'),
	collarShareRatio: s(1.35, 'ratio', 'Collar radius as a share of its opening radius', 'FORM-5'),
	treeTrunkM: s(0.25, 'm', 'Side of a court tree trunk', 'FORM-8'),
	treeHeightM: s(5.5, 'm', 'Height of a court tree', 'FORM-8'),
	treeCrownM: s(2.2, 'm', 'Radius of a court tree crown', 'FORM-8'),
	capShareRatio: s(
		0.55,
		'ratio',
		'Planted cap of a dome: its plan size and rise as shares of the dome',
		'FORM-8'
	),
	insetLimitRatio: s(
		0.6,
		'ratio',
		'Largest inset of a fill as a share of its cell inradius',
		'FORM-9'
	),
	figureOpeningClearanceDivisor: s(
		3,
		'ratio',
		'Minimum span in opening radii to leave clearance around a figure',
		'FORM-5'
	),
	chamferMaximumEdgeShareRatio: s(
		1 / 3,
		'ratio',
		'Largest share of an edge cut by one chamfer',
		'FORM-2'
	)
});

/** Numeric house dress defaults, in meters, counts or dimensionless ratios. */
export const settings = joinSettings(skin, profiles);

/** Frozen defaults consumed by the dress kernels and style rows. */
export const defaults = settingValues(settings);
