import { defineSettings } from '../setting';

type Unit = 'm' | 'ratio' | 'count';
const dressSetting = (value: number, unit: Unit, meaning: string, principle: string) => ({
	value,
	unit,
	meaning,
	principle,
	bounds: unit === 'count' ? { min: 1 } : { min: 0 }
});

export const profiles = defineSettings({
	memphisInsetM: dressSetting(
		0.45,
		'm',
		'Gap kept between a Memphis solid and its cell sides',
		'FORM-2'
	),
	memphisRoofRiseRatio: dressSetting(
		0.95,
		'ratio',
		'Height of a Memphis roof solid as a share of one storey',
		'FORM-2'
	),
	memphisOpeningPitchM: dressSetting(7, 'm', 'Wall length per Memphis figure opening', 'FORM-2'),
	memphisOpeningShareRatio: dressSetting(
		0.3,
		'ratio',
		'Share of exposed Memphis wall storeys that carry a figure',
		'FORM-2'
	),
	memphisOpeningSizeM: dressSetting(0.95, 'm', 'Radius of a Memphis figure opening', 'FORM-2'),
	archigramCapsuleInsetM: dressSetting(
		0.7,
		'm',
		'Gap between an Archigram capsule and its cell sides',
		'FORM-3'
	),
	archigramOpeningPitchM: dressSetting(2.6, 'm', 'Capsule wall length per porthole', 'FORM-3'),
	archigramOpeningShareRatio: dressSetting(
		0.8,
		'ratio',
		'Share of exposed capsule sides that carry a porthole',
		'FORM-3'
	),
	archigramOpeningSizeM: dressSetting(0.42, 'm', 'Porthole radius', 'FORM-3'),
	organicInsetM: dressSetting(
		0.12,
		'm',
		'Gap kept between an organic pod and its cell sides',
		'FORM-1'
	),
	organicRoundShareRatio: dressSetting(
		0.72,
		'ratio',
		'Corner radius of an organic pod as a share of its cell inradius',
		'FORM-1'
	),
	organicRoofRiseRatio: dressSetting(
		0.75,
		'ratio',
		'Height of an organic dome as a share of one storey',
		'FORM-1'
	),
	organicOpeningPitchM: dressSetting(4.6, 'm', 'Wall length per round organic opening', 'FORM-2'),
	organicOpeningShareRatio: dressSetting(
		0.55,
		'ratio',
		'Share of exposed organic wall storeys that carry an opening',
		'FORM-2'
	),
	organicOpeningSizeM: dressSetting(0.8, 'm', 'Radius of a round organic opening', 'FORM-2'),
	organicTreeShareRatio: dressSetting(
		0.75,
		'ratio',
		'Share of court cells holding a tree at complexity 1',
		'FORM-8'
	),
	organicPlanterM: dressSetting(0.55, 'm', 'Width and height of a planted terrace edge', 'FORM-8'),
	curveSegments: dressSetting(
		16,
		'count',
		'Segments of a full circle in rounded fills, domes and figures',
		'FORM-2'
	),
	domeRings: dressSetting(4, 'count', 'Rings of a dome between its base and apex', 'FORM-2'),
	roundBlockShareRatio: dressSetting(
		0.92,
		'ratio',
		'Corner radius of a round primitive as a share of its cell inradius',
		'FORM-2'
	),
	chamferShareRatio: dressSetting(
		0.4,
		'ratio',
		'Chamfer of a cut primitive as a share of its cell inradius',
		'FORM-2'
	),
	wedgeLowRatio: dressSetting(
		0.12,
		'ratio',
		'Low edge of a mono-pitch wedge as a share of its rise',
		'FORM-2'
	),
	figureDepthM: dressSetting(
		0.16,
		'm',
		'Thickness of an opening figure, centered on its wall',
		'FORM-3'
	),
	collarShareRatio: dressSetting(
		1.35,
		'ratio',
		'Collar radius as a share of its opening radius',
		'FORM-5'
	),
	treeTrunkM: dressSetting(0.25, 'm', 'Side of a court tree trunk', 'FORM-8'),
	treeHeightM: dressSetting(5.5, 'm', 'Height of a court tree', 'FORM-8'),
	treeCrownM: dressSetting(2.2, 'm', 'Radius of a court tree crown', 'FORM-8'),
	capShareRatio: dressSetting(
		0.55,
		'ratio',
		'Planted cap of a dome: its plan size and rise as shares of the dome',
		'FORM-8'
	),
	insetLimitRatio: dressSetting(
		0.6,
		'ratio',
		'Largest inset of a fill as a share of its cell inradius',
		'FORM-9'
	),
	figureOpeningClearanceDivisor: dressSetting(
		3,
		'ratio',
		'Minimum span in opening radii to leave clearance around a figure',
		'FORM-5'
	),
	chamferMaximumEdgeShareRatio: dressSetting(
		1 / 3,
		'ratio',
		'Largest share of an edge cut by one chamfer',
		'FORM-2'
	)
});
