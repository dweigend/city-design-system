import { defineSettings, joinSettings, settingValues } from '../setting';
import { frameSettings } from './frames';
import { pierceSettings } from './pierce';
import { placementSettings } from './placement';
import { physicalSettings } from './physical';
import { shellSettings, surveyedShellSettings } from './shell';

/** Module body inset and port orientation. */
const bodySettings = defineSettings({
	insertDepthRangeM: {
		value: [0.55, 0.72, 0.9],
		unit: 'm',
		meaning: 'Minimum, default and maximum insertion depth',
		principle: 'FORM-15'
	},
	insertClearanceRangeM: {
		value: [0, 0.32, 0.4],
		unit: 'm',
		meaning: 'Minimum, default and maximum clearance per side',
		principle: 'FORM-15',
		rationale:
			'The default joint stays several pixels wide at tile scale, so the pocket reads (#267).'
	},
	insertEditStepM: {
		value: 0.01,
		unit: 'm',
		meaning: 'Inspector step for depth and joint',
		rationale:
			'A centimetre step makes adjustments visible without changing the box topology at incidental noise.'
	},
	positionToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Allowed error at an intended datum, bay axis or contact',
		rationale: 'Allows small fitting differences at architectural scale.'
	},
	readableOffsetM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Smallest intentional stagger between nearby parallel faces',
		rationale: 'Makes a step legible as a deliberate offset.'
	},
	spanLandingDepthM: {
		value: 1.1,
		unit: 'm',
		meaning: 'Clear vestibule depth behind a span landing',
		principle: 'FORM-5'
	},
	spanLandingMarginM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Minimum remaining wall beside a span entrance',
		principle: 'FORM-6'
	},
	sinkMinimumWebM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Minimum residual web behind a sink pocket',
		principle: 'FORM-15'
	},
	sinkPortClearanceM: {
		value: 0,
		unit: 'm',
		meaning: 'Clearance around a legacy aperture without an explicit requirement',
		rationale: 'Existing ports use the full host face and reserve no exterior margin.'
	},
	moduleInsetM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Gap between a module body and the faces of its cells',
		principle: 'FORM-5',
		rationale: 'Leaves room for the visible connector between two bodies.'
	},
	pointKeyDecimals: {
		value: 6,
		unit: 'count',
		meaning: 'Decimal places used to compare consecutive aperture vertices',
		rationale: 'Micrometer precision collapses nearly coincident opening points.'
	},
	normalMergeCosine: {
		value: 0.999,
		unit: 'ratio',
		meaning: 'Least cosine of two face normals that count as one direction at a body corner',
		rationale: 'Coplanar faces of neighboring cells of one body inset together.'
	},
	insetRegularization: {
		value: 1e-6,
		unit: 'ratio',
		meaning: 'Damping of the corner inset solve where fewer than three directions meet',
		rationale: 'Keeps the solve defined on a flat or edge corner, far below a millimeter.'
	},
	sideNormalMaxZ: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Largest vertical share of a face normal that still counts as a side',
		rationale: 'Accepts the leaning sides of antiprism cells, rejects floors and roofs.'
	}
});

export const settings = joinSettings(
	bodySettings,
	placementSettings,
	frameSettings,
	shellSettings,
	pierceSettings,
	physicalSettings,
	surveyedShellSettings
);
export const defaults = settingValues(settings);
