import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	grownCitySizeM: {
		value: 4200,
		unit: 'm',
		meaning: 'Extent of the grown Town preset with an occupied high-rise center',
		principle: 'CITY-12'
	},
	grownCenterRadiusM: {
		value: 420,
		unit: 'm',
		meaning: 'Radius of the Town study around the grown city peak',
		rationale: 'Keeps the high-rise center large enough to read its occupied storeys.'
	},
	detailedHouseCap: {
		value: 48,
		unit: 'houses',
		meaning:
			'Maximum full-detail houses built for one town review across all frames and focuses (bounded by the 48-house salience ceiling)',
		bounds: { min: 0, max: 48 },
		principle: 'MAT-15'
	}
});

/** The runtime detail budget of the whole-town review. */
export const defaults = settingValues(settings);
