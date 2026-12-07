import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	cutawayFill: {
		value: 0.9,
		unit: 'ratio',
		meaning: 'Share of the view used to frame the cutaway',
		principle: 'COLOR-10'
	},
	cutawayBearingRad: {
		value: 0.34,
		unit: 'rad',
		meaning: 'Camera bearing that exposes the two section faces',
		principle: 'COLOR-10'
	},
	cutawayElevationRad: {
		value: 0.33,
		unit: 'rad',
		meaning: 'Camera elevation that keeps the upper model and section visible',
		principle: 'COLOR-9'
	},
	hiddenRootOpacity: {
		value: 0.78,
		unit: 'ratio',
		meaning: 'Hairline visibility for roots seen through soil',
		principle: 'COLOR-9'
	},
	colonyPatchRadiusM: {
		value: 0.14,
		unit: 'm',
		meaning: 'Visible half width of a colonized surface sample',
		principle: 'CITY-10'
	},
	colonyOverlayM: {
		value: 0.012,
		unit: 'm',
		meaning: 'Offset of colony marks from their roof or facade',
		rationale: 'Keeps co-located surface marks from flickering against the host mesh.'
	}
});
export const defaults = settingValues(settings);
