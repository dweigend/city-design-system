import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	sinkSeeds: {
		value: [7, 19, 43, 101, 257, 509, 1021, 4093],
		unit: 'uint32',
		meaning: 'Eight fixed house seeds for sink acceptance',
		rationale: 'The sample exercises occupancy and the seeded insertion choices.'
	},
	sinkChangeSeed: {
		value: 19,
		unit: 'uint32',
		meaning: 'Common seed for four controlled sink variations',
		rationale: 'Keeps plan and guest count reproducible across inspector changes.'
	}
});
export const study = settingValues(settings);
