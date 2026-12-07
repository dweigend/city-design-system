import { defineSettings } from '../setting';

export const physicalSettings = defineSettings({
	cutGridM: {
		value: 0.000001,
		unit: 'm',
		meaning: 'Resolution of signed distances and projected face loops for prism cuts',
		rationale: 'Micrometre resolution makes coincident edges reproducible at architectural scale.'
	},
	hollowMarginM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Default minimum web around a hollow and between hollows',
		principle: 'FORM-15'
	},
	ribbonThicknessM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Default folded plate thickness measured normal to each segment',
		rationale: 'Matches the architectural model stock used for folded plate studies.'
	}
});
