import { defineSettings, joinSettings, settingValues } from '../setting';
import { profiles } from './profiles';
import { skin } from './skin';

/** Numeric house dress defaults, in meters, counts or dimensionless ratios. */
const scale = defineSettings({
	calmAreaM2: {
		value: 450,
		unit: 'm²',
		meaning:
			'Largest cell space of a calm house: it draws one fill, roof and opening kind and few colours, and keeps the eaves line',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-2',
		rationale:
			'Perimeter parcels are 100–320 m²; neighbours vary by seed, not by noise inside one small house.'
	},
	largeUnitAreaM2: {
		value: 4000,
		unit: 'm²',
		meaning:
			'Cell space area from which one large building fills the whole unit with the style row large tendency',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-1',
		rationale:
			'Merged units and halls span several coarse cells; one coarse cell (about 3,600 m²) stays a court house.'
	},
	largeOpeningScaleRatio: {
		value: 2,
		unit: 'ratio',
		meaning: 'Scale of opening pitch, width and height on a large building: a few big openings',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	}
});

export const houseScaleDefaults = settingValues(scale);

export const settings = joinSettings(skin, profiles, scale);

/** Frozen defaults consumed by the dress kernels and style rows. */
export const defaults = settingValues(settings);
