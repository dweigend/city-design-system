import { defineSettings } from '../setting';

export const pilotSettings = defineSettings({
	pilotPortalCount: {
		value: 6,
		unit: 'ribs',
		meaning: 'Number of repeated free-standing portal ribs',
		rationale: 'Carries the PILOT canopy repetition fixture.'
	},
	pilotPortholeCount: {
		value: 3,
		unit: 'openings',
		meaning: 'Number of portholes in each tower rank',
		principle: 'FORM-15'
	},
	pilotPortholeStartM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Centre height of the first porthole above the plinth',
		principle: 'FORM-15'
	},
	pilotPortholePitchM: {
		value: 1.75,
		unit: 'm',
		meaning: 'Common vertical pitch of both porthole ranks',
		principle: 'FORM-15'
	},
	pilotPortholeM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Outer diameter of the faceted portholes',
		principle: 'FORM-15'
	},
	pilotSlotM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Short dimension of a facade slot or loggia',
		principle: 'FORM-15'
	},
	pilotJambM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Minimum readable width of a solid facade jamb',
		principle: 'FORM-15'
	}
});
