import { defineSettings, settingValues } from '../setting';

/** Core layouts, seeded draws and camera of the shell study (#231). */
export const shellStudySettings = defineSettings({
	shellStudyCellM: {
		value: 6,
		unit: 'm',
		meaning: 'Width and depth of one study bay',
		principle: 'GRID-7'
	},
	shellStudyLevelM: {
		value: 3.5,
		unit: 'm',
		meaning: 'Storey height of the study lattice',
		principle: 'GRID-8'
	},
	shellStudySiteCells: {
		value: 9,
		unit: 'count',
		meaning: 'Bays along each side of the square study site',
		rationale: 'Leaves ground for the legs around the widest core with two wings.'
	},
	shellStudyOriginCell: {
		value: [3, 3],
		unit: 'count',
		meaning: 'Bay of the south-west corner of the main core',
		rationale: 'Leaves one free bay for a wing on every side.'
	},
	shellStudySlab: {
		value: [3, 1, 2],
		unit: 'count',
		meaning: 'Bays in X and Y and storeys of the slab core',
		rationale: 'Long and low: the shell reads as a long glass case.'
	},
	shellStudyTower: {
		value: [1, 1, 5],
		unit: 'count',
		meaning: 'Bays in X and Y and storeys of the tower core',
		rationale: 'Tall and narrow: the shell reads as a vitrine.'
	},
	shellStudyBlock: {
		value: [2, 2, 3],
		unit: 'count',
		meaning: 'Bays in X and Y and storeys of the block core',
		rationale: 'Square and middle height.'
	},
	shellStudyWingCount: {
		value: [0, 2],
		unit: 'count',
		meaning: 'Fewest and most wings beside the main core',
		principle: 'FORM-16'
	},
	shellStudyWingFill: {
		value: [0.45, 0.75],
		unit: 'ratio',
		meaning: 'Width of a wing across its attachment, as a share of its bay',
		principle: 'FORM-16',
		rationale: 'A narrower wing leaves a re-entrant notch on both sides of the shell.'
	},
	shellStudyFacetChoices: {
		value: [4, 6, 8, 12],
		unit: 'count',
		meaning: 'Facet counts a seed may draw',
		principle: 'FORM-16'
	},
	shellStudyYawDeg: {
		value: [6, 22],
		unit: 'deg',
		meaning: 'Smallest and largest drawn shell yaw; the sign is drawn separately',
		principle: 'GRID-10',
		rationale: 'Six degrees is the least turn that reads as deliberate.'
	},
	shellStudyBearingRad: {
		value: 0.62,
		unit: 'rad',
		meaning: 'Camera bearing for the shell study',
		rationale: 'Shows two shell faces and the legs at one corner.'
	},
	shellStudyElevationRad: {
		value: 0.42,
		unit: 'rad',
		meaning: 'Camera elevation for the shell study',
		rationale: 'Looks over the rim into the shell.'
	},
	shellStudyFit: {
		value: 0.9,
		unit: 'ratio',
		meaning: 'Projected house share of the viewport',
		rationale: 'The house fills most of a contact-sheet tile.'
	}
});

export const shellStudyDefaults = settingValues(shellStudySettings);
