import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	seamParameterTolerance: {
		value: 1e-9,
		unit: 'ratio',
		meaning: 'Arithmetic tolerance for comparing positions along one addressed parcel seam',
		rationale: 'Reversed intervals can differ in their last digits after projection.'
	}
});

export const defaults = settingValues(settings);
