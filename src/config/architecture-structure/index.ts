import { defineSettings, settingValues } from '../setting';

/** Frame bearing tolerance and nominal structural loads per occupied module cell. */
export const settings = defineSettings({
	levelToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Largest offset at which two joint heights still count as level',
		rationale: 'Allows the frame to spread a load among near-level floor joints.'
	},
	cellLoadKN: {
		value: 60,
		unit: 'kN',
		meaning: 'Nominal gravity load of one occupied cell',
		rationale: 'Order of a furnished storey cell; only the load path matters here.'
	}
});

export const defaults = settingValues(settings);
