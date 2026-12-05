import { defineSettings, joinSettings, settingValues } from '../setting';
import { frameSettings } from './frames';
import { placementSettings } from './placement';

/** Module body inset and port orientation. */
const bodySettings = defineSettings({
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

export const settings = joinSettings(bodySettings, placementSettings, frameSettings);
export const defaults = settingValues(settings);
