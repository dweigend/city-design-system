import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	sectionHeadingLevel: {
		value: 3,
		unit: 'heading level',
		meaning: 'Heading level of a sidebar section trigger',
		rationale: 'Sections sit directly below the chapter heading of the lead demo.'
	}
});

export const defaults = settingValues(settings);
