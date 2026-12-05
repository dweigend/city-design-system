import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	shellSeeds: {
		value: [1, 2, 4, 7, 8, 12, 23, 36],
		unit: 'uint32',
		meaning: 'Eight fixed core layouts for the shell acceptance run',
		rationale: 'Slab, tower and block, each with and without wings, and every facet choice.'
	},
	shellChangeSeed: {
		value: 19,
		unit: 'uint32',
		meaning: 'Common seed for the four shell parameter changes',
		rationale: 'A slab with two wings, so the changes act on a notched outline.'
	}
});
export const study = settingValues(settings);
