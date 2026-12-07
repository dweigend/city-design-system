import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	pierceSeeds: {
		value: [1, 2, 3, 4, 5, 6, 7, 8],
		unit: 'uint32',
		meaning: 'Eight fixed seeds of the pierce acceptance run on each core',
		rationale: 'Plain consecutive seeds: every facet choice, wing count and guest count appears.'
	},
	pierceChangeSeed: {
		value: 4,
		unit: 'uint32',
		meaning: 'Common seed for the four pierce parameter changes',
		rationale: 'Six facets and four guests, so selection and protrusion both have room to act.'
	}
});
export const study = settingValues(settings);
