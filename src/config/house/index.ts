import { defineSettings, settingValues } from '../setting';

/** Defaults for new house documents. */
export const settings = defineSettings({
	width: {
		value: 12,
		unit: 'm',
		meaning: 'Default bounding-box width of a house',
		rationale: 'Leaves room for courtyard wings around an open center',
		bounds: { exclusiveMin: 0 }
	},
	height: {
		value: 15,
		unit: 'm',
		meaning: 'Default bounding-box height of a house',
		rationale: 'Fits a two-story tower base, a shaft and a crown at standard story height',
		bounds: { exclusiveMin: 0 }
	},
	complexity: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Default complexity of a house',
		rationale: 'Starts halfway through the range of variation available to typologies',
		bounds: { min: 0, max: 1 }
	}
});

/** Numeric house input defaults consumed by the world document constructors. */
export const defaults = settingValues(settings);
