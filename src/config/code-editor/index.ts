import { defineSettings, settingValues } from '../setting';
import format from './format.json';

export const settings = defineSettings({
	codeColumns: {
		value: format.codeColumns,
		unit: 'columns',
		meaning: 'Width of a formatted preset line',
		rationale: 'Keeps preset code beside the stage at desktop widths.'
	},
	codeTabSize: {
		value: format.codeTabSize,
		unit: 'columns',
		meaning: 'Display width of one preset tab',
		rationale: 'Matches the preset source formatter.'
	},
	codeContinuationColumns: {
		value: 4,
		unit: 'columns',
		meaning: 'Indent of a soft-wrapped continuation beyond the source indentation',
		rationale: 'Keeps continuation lines distinct from the beginning of a statement.'
	},
	codeMaxIndentColumns: {
		value: 12,
		unit: 'columns',
		meaning: 'Maximum source indentation added to a soft-wrapped continuation',
		rationale: 'Leaves space for code at narrow editor widths.'
	}
});

export const defaults = settingValues(settings);
