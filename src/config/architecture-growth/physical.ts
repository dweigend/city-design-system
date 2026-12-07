import { defineSettings, settingValues } from '../setting';

export const physicalSettings = defineSettings({
	cantileverLimit: {
		value: 3,
		unit: 'ratio',
		meaning: 'Default maximum unsupported projection divided by bearing depth',
		principle: 'FORM-13'
	}
});
export const physicalDefaults = settingValues(physicalSettings);
