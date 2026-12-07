import { defineSettings } from '../setting';

/** Openings, collars and margins of a guest that pierces a shell plate (FORM-15, FORM-16). */
export const pierceSettings = defineSettings({
	pierceCollarM: {
		value: 0.09,
		unit: 'm',
		meaning: 'Width of the collar bars that frame a pierce opening',
		principle: 'FORM-15',
		rationale: 'Wider than the plate, so the frame reads as its own part around the cut.'
	},
	pierceCollarInM: {
		value: 0.12,
		unit: 'm',
		meaning: 'Reach of the collar past the inner plate face',
		principle: 'FORM-15',
		rationale: 'Shows the frame from inside the shell as well.'
	},
	pierceCollarOutM: {
		value: 0.22,
		unit: 'm',
		meaning: 'Reach of the collar past the outer plate face',
		principle: 'FORM-15',
		rationale: 'Casts a visible reveal around the guest on the outside.'
	},
	pierceClearanceM: {
		value: 0.03,
		unit: 'm',
		meaning: 'Default gap between a piercing guest and its collar',
		principle: 'FORM-15',
		rationale: 'A hairline joint: the guest passes the frame without touching it.'
	},
	pierceEdgeMarginM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Least plate left between a collar and the plate ends, legs and rim',
		principle: 'FORM-16',
		rationale: 'Above the 0.6 m readable strip of wall, so a corner stays a corner.'
	},
	pierceOpeningGapM: {
		value: 0.75,
		unit: 'm',
		meaning: 'Least plate left between two collars on one plate',
		principle: 'FORM-15',
		rationale: 'Two openings read as two bays, not as one torn slot.'
	},
	pierceMinProtrusionM: {
		value: 0.75,
		unit: 'm',
		meaning: 'Least reach of a piercing guest past the outer plate face',
		principle: 'FORM-15',
		rationale: 'Clearly past the collar: the guest shows on both sides of the wall.'
	},
	pierceMinInsideM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Least reach of a piercing guest inside the inner plate face',
		principle: 'FORM-15',
		rationale: 'The guest continues inside the shell instead of sitting in the wall.'
	},
	pierceMaxObliqueRad: {
		value: 0.5,
		unit: 'rad',
		meaning: 'Largest plan angle between a piercing guest and the plate normal',
		principle: 'FORM-16',
		rationale: 'About 29 degrees: the opening stays a framed bay, not a long slit.'
	},
	pierceFraction: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Default share of eligible guests that a rule selection lets pierce',
		principle: 'FORM-15',
		rationale: 'Most guests pierce; some stay visible inside the shell.'
	},
	pierceProtrusionRange: {
		value: [0.22, 0.32, 0.45],
		unit: 'ratio',
		meaning: 'Minimum, default and maximum protrusion as a share of the guest length',
		principle: 'FORM-15',
		rationale:
			'From a stub past the collar to almost half the guest outside. Below 0.22 the end face of a narrow tower guest crowds its plate, and the rule finds no pierce on some seeds (#300).'
	},
	pierceProtrusionStep: {
		value: 0.01,
		unit: 'ratio',
		meaning: 'Inspector step of the protrusion share',
		rationale: 'One percent of a guest is a few centimetres.'
	}
});
