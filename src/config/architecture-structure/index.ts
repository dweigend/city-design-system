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
	barEndpointQuantumM: {
		value: 1e-6,
		unit: 'm',
		meaning: 'World-space resolution for deduplicating visible frame segment endpoints',
		rationale: 'Keeps arithmetic drift below the visible detail of a bar.'
	},
	maxFrameBayStations: {
		value: 4096,
		unit: 'count',
		meaning: 'Maximum number of visible frame stations along one wall panel or roof edge',
		rationale: 'Bounds the work of subdividing a perimeter even at extreme authored offsets.'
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
	foundationDepthM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Thickness of the bearing pad beneath the lowest occupied storey',
		principle: 'FORM-14',
		rationale: 'The pad reads as a compact foundation beside a full-height basement.'
	},
	freeBodyLoadKNM3: {
		value: 1,
		unit: 'kN/m³',
		meaning: 'Nominal downward load per cubic metre of free body material',
		rationale:
			'Both structural systems use nominal loads to validate and compare continuous load paths.'
	},
	cellLoadKN: {
		value: 60,
		unit: 'kN',
		meaning: 'Nominal gravity load of one occupied cell',
		rationale: 'Order of a furnished story cell; only the load path matters here.'
	}
});

export const defaults = settingValues(settings);

export const { foundationDepthM } = defaults;
