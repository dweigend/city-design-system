import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	frameSeeds: {
		value: [7, 19, 43, 101, 257, 509, 1021, 4093],
		unit: 'uint32',
		meaning: 'Fixed ensemble seeds for frame acceptance',
		rationale: 'Exercises a recurring sample of distinct seeded volumes and port poses.'
	},
	frameChangeSeed: {
		value: 43,
		unit: 'uint32',
		meaning: 'Shared seed for zero yaw, maximum yaw, polar and twist placement',
		rationale: 'Holds the nominal layout and storeys constant across the four changes.'
	}
});
export const study = settingValues(settings);
