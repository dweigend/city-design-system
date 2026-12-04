import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	rimStrokePx: {
		value: 0.88,
		unit: 'px',
		meaning: 'Stroke width at a structural crease of a spatial module',
		principle: 'FORM-6'
	},
	memberStrokePx: {
		value: 0.44,
		unit: 'px',
		meaning: 'Hairline width of a secondary spatial member',
		principle: 'FORM-6'
	},
	spatialMemberOpacity: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Opacity of fine structural members in the spatial module study',
		principle: 'FORM-6'
	},
	coplanarNormalCosine: {
		value: 0.9999,
		unit: 'ratio',
		meaning: 'Normal agreement above which a partition edge is a coplanar seam',
		rationale: 'Keeps the primary stroke on actual corners and silhouettes.'
	},
	guideStrokePx: {
		value: 0.56,
		unit: 'px',
		meaning: 'Hairline width of the exterior spatial guide',
		principle: 'GRID-8'
	},
	guideOpacity: {
		value: 0.15,
		unit: 'ratio',
		meaning: 'Opacity of the exterior spatial guide',
		principle: 'GRID-8'
	},
	ghostStrokeOpacity: {
		value: 0.16,
		unit: 'ratio',
		meaning: 'Hairline opacity of an offered spatial cell',
		rationale: 'Keeps individually selectable cells visible through the guide.'
	}
});

export const defaults = settingValues(settings);
