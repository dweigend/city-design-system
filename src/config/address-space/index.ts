import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	facePlanarityToleranceM: {
		value: 1e-8,
		unit: 'm',
		meaning: 'Maximum distance from a dockable face plane',
		rationale: 'Allows floating-point error in world coordinates while excluding warped faces.'
	},
	faceTurnToleranceM2: {
		value: 1e-10,
		unit: 'm²',
		meaning: 'Arithmetic tolerance for oriented double area on a face',
		rationale: 'Separates collinear points from a physical corner.'
	}
});

export const defaults = settingValues(settings);
