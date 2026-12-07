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

/** Dimensions and sampling limits for surveyed shells. */
export const surveyedShellSettings = defineSettings({
	facadeBandCount: {
		value: 3,
		unit: 'count',
		meaning: 'Default number of facade band courses',
		bounds: { min: 1, max: 128 },
		rationale: 'Caps the work of meshing repeated bands and cuffs on each bay.'
	},
	facadeBandDepthM: {
		value: 0.34,
		unit: 'm',
		meaning: 'Depth of a spanned facade band',
		bounds: { exclusiveMin: 0 },
		rationale: 'Gives the band a visible sill and a shadowed reveal.'
	},
	envelopeClipGrowthM: {
		value: 0.13,
		unit: 'm',
		meaning: 'Total thickness added at a facade clip',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-5',
		rationale: 'Separates the connector silhouette from the band profile.'
	},
	envelopeClipLengthM: {
		value: 0.48,
		unit: 'm',
		meaning: 'Preferred length of a cuff from a grip along a seam',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-5',
		rationale: 'Makes the surveyed contact visible at building scale.'
	},
	envelopeClipSpanRatio: {
		value: 0.2,
		unit: 'ratio',
		meaning: 'Maximum fraction of a span occupied by each end clip',
		bounds: { exclusiveMin: 0, exclusiveMax: 0.5 },
		rationale: 'Keeps the connector ends separate even at short spans.'
	},
	membraneCuffWidthM: {
		value: 0.23,
		unit: 'm',
		meaning: 'Section width at a membrane grip',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-5',
		rationale: 'Makes each pinned edge contact visible against the fabric.'
	},
	membraneSagRatio: {
		value: 0.12,
		unit: 'ratio',
		meaning: 'Default unloaded sag relative to the shortest edge',
		bounds: { min: 0, max: 0.5 },
		rationale: 'Allows the fabric to dip while retaining the corner silhouette.'
	},
	membraneTensionRatio: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Default normalized tension of the membrane',
		bounds: { exclusiveMin: 0, max: 1 },
		rationale: 'Limits the center sag with the perimeter held.'
	},
	membraneSubdivisions: {
		value: 16,
		unit: 'count',
		meaning: 'Default sample intervals along each membrane axis',
		bounds: { min: 2, max: 128 },
		rationale: 'Resolves the fabric curvature within a bounded mesh budget.'
	},
	envelopeGripToleranceM: {
		value: 1e-8,
		unit: 'm',
		meaning: 'Minimum resolved span and allowance for projected edge-grip roundoff',
		bounds: { exclusiveMin: 0 },
		rationale: 'Rejects collapsed spans and absorbs roundoff in the surveyed frame.'
	}
});
