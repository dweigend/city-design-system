import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	transportStepS: {
		value: 0.05,
		unit: 's',
		meaning: 'Distance between scrub positions and one arrow-key step on the timeline',
		bounds: { exclusiveMin: 0 },
		rationale: 'Three frames at 60 Hz: fine enough to stop on a pulse, coarse enough to read.'
	},
	transportTimeFractionDigits: {
		value: 2,
		unit: 'decimal digits',
		meaning: 'Decimal places of the time shown and announced by the scrubber',
		bounds: { min: 0 },
		rationale: 'Two places show every scrub step and an end that falls between steps.'
	},
	transportLaneWidth: {
		value: 240,
		unit: 'SVG units',
		meaning: 'View box width of one timeline lane, stretched to the timeline',
		bounds: { exclusiveMin: 0 },
		rationale: 'Gives a lane more horizontal resolution than its usual sample count.'
	},
	transportLaneHeight: {
		value: 16,
		unit: 'SVG units',
		meaning: 'View box height of one timeline lane',
		bounds: { exclusiveMin: 0 },
		rationale: 'Four grid units: a lane reads as a strip beside its one-line label.'
	},
	transportLaneFloor: {
		value: 1,
		unit: 'SVG units',
		meaning: 'Height of a lane at its lowest value',
		bounds: { min: 0 },
		rationale: 'A resting track stays visible as a hairline instead of vanishing.'
	}
});

export const defaults = settingValues(settings);
