import { defineSettings, settingValues } from '../setting';

/** Frame bearing tolerance and nominal structural loads per occupied module cell. */
export const settings = defineSettings({
	frameBearingToleranceM: {
		value: 1e-6,
		unit: 'm',
		meaning: 'Numerical tolerance for vertical drops onto resolved roof faces',
		principle: 'GRID-10',
		rationale: 'Treats coincident contacts and projected edges as closed under rotation.'
	},
	levelToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Largest offset at which two joint heights still count as level',
		rationale: 'Allows the frame to spread a load among near-level floor joints.'
	},
	bodyCreaseCosine: {
		value: 0.9999,
		unit: 'ratio',
		meaning: 'Smallest cosine between two face normals that still counts as one flat face',
		principle: 'FORM-6'
	},
	cellLoadKN: {
		value: 60,
		unit: 'kN',
		meaning: 'Nominal gravity load of one occupied cell',
		rationale: 'Order of a furnished story cell; only the load path matters here.'
	}
});

export const defaults = settingValues(settings);
