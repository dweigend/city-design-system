import { defineSettings, settingValues } from '../setting';
import { settings as acceptance } from '../variant-acceptance';

/** Guests, their seeded draws and the camera of the pierce study (#232). */
export const pierceStudySettings = defineSettings({
	pierceStudyWings: {
		value: [1, 2],
		unit: 'count',
		meaning: 'Fewest and most wings of the group core',
		principle: 'FORM-4',
		rationale: 'A group is a main mass with one or two attached wings.'
	},
	pierceStudyFacets: {
		value: [4, 6, 8],
		unit: 'count',
		meaning: 'Shell facet counts a pierce study may draw',
		principle: 'FORM-16',
		rationale: 'Twelve facets leave plates too short to frame a bay with its corner margins.'
	},
	pierceStudyGuestCount: {
		value: [2, 5],
		unit: 'count',
		meaning: 'Fewest and most guests a seed draws from the core faces',
		principle: 'FORM-15',
		rationale: 'Few bold volumes; NEST3 read best with two to seven.'
	},
	pierceStudyWidthM: {
		value: [1.8, 3.2],
		unit: 'm',
		meaning: 'Narrowest and widest guest across its axis',
		principle: 'FORM-15',
		rationale: 'From a bay window to a room-wide box, always narrower than its face bay.'
	},
	pierceStudyHeightM: {
		value: [1.2, 2.2],
		unit: 'm',
		meaning: 'Lowest and highest guest',
		principle: 'FORM-15',
		rationale: 'Below one storey, so a guest reads as a volume, not as a floor.'
	},
	pierceStudyDepthM: {
		value: [0.55, 0.9],
		unit: 'm',
		meaning: 'Shallowest and deepest anchor of a guest in its core',
		principle: 'FORM-15',
		rationale: 'Past the readable offset of the end face, short of the core corners.'
	},
	pierceStudyInsideReachM: {
		value: [0.6, 1.6],
		unit: 'm',
		meaning: 'Least and most reach of a guest that stays inside the shell',
		principle: 'FORM-16',
		rationale: 'Clearly out of the core, never closer to a plate than the inside gap.'
	},
	pierceStudyInsideGapM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Least clear space between a guest that stays inside and any shell plate',
		principle: 'FORM-16',
		rationale: 'The guest reads as inside the shell, not as touching it.'
	},
	pierceStudyFaceMarginM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Least core face left beside and above or below a guest',
		principle: 'FORM-15',
		rationale: 'Above the 0.5 m readable offset between the guest and the core edges.'
	},
	pierceStudyGuestGapM: {
		value: 0.75,
		unit: 'm',
		meaning: 'Least clear space between two guests',
		principle: 'FORM-15',
		rationale: 'NEST3 volume gap: two openings plus their collars and a strip of plate.'
	},
	pierceStudyReadableM: {
		value: [acceptance.positionToleranceM.value, acceptance.readableOffsetM.value],
		unit: 'm',
		meaning: 'Offsets between parallel faces that read as neither flush nor stepped',
		rationale: 'Uses the L5 thresholds so the study avoids ambiguous offsets.'
	},
	pierceStudyParkLevel: {
		value: 5,
		unit: 'count',
		meaning: 'Address level of the free cells where guests wait before insertion',
		rationale: 'Above every core and wing, with nothing below: a guest bears only on its anchor.'
	},
	pierceStudyParkRows: {
		value: [0, 8],
		unit: 'count',
		meaning: 'Bay rows of the parking cells, clear of every core, wing and shell',
		rationale: 'The two edge rows of the nine-bay site stay outside even a turned tower shell.'
	},
	pierceStudyMaxLengthM: {
		value: 8,
		unit: 'm',
		meaning: 'Longest guest, parked across two bays',
		principle: 'FORM-15',
		rationale: 'Spans the widest gap a faceted, turned shell leaves beside a long core face.'
	}
});

export const pierceStudyDefaults = settingValues(pierceStudySettings);
