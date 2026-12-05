import { defineSettings } from '../setting';

/** Plates, coping, legs and inspector ranges of a clearance shell (FORM-16). */
export const shellSettings = defineSettings({
	shellThicknessM: {
		value: 0.12,
		unit: 'm',
		meaning: 'Thickness of every shell plate, added outward from the clearance outline',
		principle: 'FORM-16',
		rationale: 'Reads as a cut acrylic sheet at model scale without hiding the core behind it.'
	},
	shellCopingM: {
		value: 0.08,
		unit: 'm',
		meaning: 'Height of the coping cap on top of each plate',
		principle: 'FORM-16',
		rationale: 'Gives each plate a finished edge that catches the light.'
	},
	shellCopingLipM: {
		value: 0.04,
		unit: 'm',
		meaning: 'Overhang of the coping past both plate faces',
		rationale: 'A thin lip separates the cap from the plate in a hairline drawing.'
	},
	shellLiftM: {
		value: 0.7,
		unit: 'm',
		meaning: 'Height of the legs that lift the plates above the datum',
		principle: 'FORM-16',
		rationale: 'Shows that the shell stands on its own legs and does not rest on the core.'
	},
	shellLegSpacingM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Least distance between two legs of one shell',
		rationale: 'Keeps legs apart further than the readable offset, so they read as separate posts.'
	},
	shellMinEdgeM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Shortest plate along the outline; shorter edges are absorbed by growing the outline',
		rationale: 'Avoids sliver plates where two core outlines meet at a shallow angle.'
	},
	shellNotchMinDepthM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Shallowest re-entrant notch kept between two core outlines',
		principle: 'FORM-16',
		rationale: 'A shallower notch reads as a crease, not as a step; it is filled.'
	},
	shellQuantumM: {
		value: 0.0001,
		unit: 'm',
		meaning: 'Integer grid of the outline union',
		rationale: 'A tenth of a millimetre is exact enough for metre-scale outlines.'
	},
	shellOffsetRangeM: {
		value: [0.9, 1.2, 2],
		unit: 'm',
		meaning: 'Minimum, default and maximum clearance between core and shell',
		principle: 'FORM-16',
		rationale: 'Above the 0.5 m readable offset even where a leg corner faces a core face.'
	},
	shellOffsetStepM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Inspector step of the shell clearance',
		rationale: 'Makes small changes in the gap visible.'
	},
	shellFacetRange: {
		value: [4, 8, 12],
		unit: 'count',
		meaning: 'Minimum, default and maximum facet count of the shell outline',
		principle: 'FORM-16',
		rationale: 'Four gives a box, eight a chamfered box, twelve an almost round drum.'
	},
	shellRimRangeM: {
		value: [0.9, 1.5, 2.6],
		unit: 'm',
		meaning: 'Minimum, default and maximum rise of the rim above the tallest core',
		principle: 'FORM-16',
		rationale: 'Keeps the shell above a parapet; the top reads as its own figure.'
	},
	shellRimStepM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Inspector step of the rim height',
		rationale: 'Ten centimetres is visible at house scale.'
	}
});
