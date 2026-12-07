import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	spanSeeds: {
		value: [7, 19, 43, 101, 257, 509, 1021, 4093],
		unit: 'uint32',
		meaning: 'Eight fixed layouts for the span acceptance run',
		rationale: 'The sample exercises changing body count, placement and yaw.'
	},
	spanChangeSeed: {
		value: 42,
		unit: 'uint32',
		meaning: 'Common seed for four span parameter variations',
		rationale: 'Keeps the plan fixed when the inspector mode changes.'
	}
});
export const study = settingValues(settings);
