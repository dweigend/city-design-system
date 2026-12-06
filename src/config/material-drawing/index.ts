import { defineSettings, settingValues } from '../setting';

const positive = { exclusiveMin: 0 } as const;
const share = { min: 0, max: 1 } as const;

export const settings = defineSettings({
	pencilHatchRatio: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Hatching strength on shaded faces at the pencil level',
		bounds: share,
		principle: 'COLOR-5'
	},
	pencilStrokeWidthPx: {
		value: 0.8,
		unit: 'CSS px',
		meaning: 'Width of the joint lines drawn at the pencil level',
		bounds: positive,
		principle: 'MAT-6'
	},
	pencilStrokeOpacityRatio: {
		value: 0.55,
		unit: 'ratio',
		meaning: 'Opacity of the joint lines drawn at the pencil level',
		bounds: share,
		principle: 'MAT-6'
	},
	corkGrainLightness: {
		value: 0.09,
		unit: 'Oklab L',
		meaning: 'Lightness swing of the fine even grain of cork',
		bounds: { min: 0 },
		principle: 'MAT-8'
	},
	cardGrainLightness: {
		value: 0.035,
		unit: 'Oklab L',
		meaning: 'Lightness swing of the fibre of card, grey board and the abstract ground',
		bounds: { min: 0 },
		principle: 'MAT-8'
	},
	plasterGrainLightness: {
		value: 0.034,
		unit: 'Oklab L',
		meaning: 'Lightness swing of the fine tooth on plaster and matte board',
		principle: 'MAT-8'
	},
	terrazzoGrainLightness: {
		value: 0.104,
		unit: 'Oklab L',
		meaning: 'Lightness swing of fine mineral aggregate in concrete and terrazzo',
		principle: 'MAT-8'
	},
	frostGrainLightness: {
		value: 0.04,
		unit: 'Oklab L',
		meaning: 'Lightness swing of the satin tooth on frosted acrylic',
		principle: 'MAT-8'
	},
	functionColourDistance: {
		value: 0.08,
		unit: 'Oklab ΔE',
		meaning: 'Least distance of every model tone from every flow colour, in both themes',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-11'
	},
	sedimentLightnessGap: {
		value: 0.08,
		unit: 'Oklab L',
		meaning: 'Least lightness step between neighbouring sediment bands of a cut, in both themes',
		rationale:
			'Bands that differ in lightness stay apart in grey prints and for colour-blind readers.',
		bounds: { exclusiveMin: 0 }
	},
	grainCellM: {
		value: 0.022,
		unit: 'm',
		meaning: 'Size of one grain speck in world meters',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-8'
	},
	corkGrainCellM: {
		value: 0.058,
		unit: 'm',
		meaning: 'Size of the fine cork grain before elongating the fibres',
		principle: 'MAT-8'
	},
	plasterGrainCellM: {
		value: 0.043,
		unit: 'm',
		meaning: 'Size of the primary matte board and plaster grain cell',
		principle: 'MAT-8'
	},
	terrazzoGrainCellM: {
		value: 0.075,
		unit: 'm',
		meaning: 'Size of the fine mineral grain cell before scaling the coarse aggregate layer',
		principle: 'MAT-8'
	}
});

export const defaults = settingValues(settings);
