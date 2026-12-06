import { defineSettings, settingValues } from '../setting';

export const physicalSettings = defineSettings({
	cantileverLimit: {
		value: 3,
		unit: 'ratio',
		meaning: 'Default maximum unsupported projection divided by bearing depth',
		principle: 'FORM-13'
	},
	freeBodyLoadKNM3: {
		value: 1,
		unit: 'kN/m³',
		meaning: 'Nominal downward load per cubic metre of free body material',
		rationale: 'The stack model uses nominal loads to validate and compare continuous load paths.'
	}
});
export const physicalDefaults = settingValues(physicalSettings);
