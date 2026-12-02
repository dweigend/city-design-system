import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	openGardenLimit: {
		value: 18,
		unit: 'gardens',
		meaning: 'Number of existing open spaces and unbuilt holdings planted away from study blocks',
		rationale: 'Distributes model greenery without filling every open space.'
	}
});

/** Park selection in the default town review recipe. */
export const defaults = settingValues(settings);
