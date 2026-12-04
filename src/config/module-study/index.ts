import { defineSettings, settingValues } from '../setting';

/** Tunables of the modular-house study: one parcel, a frame, plug-in modules and their joints. */
export const settings = defineSettings({
	frameStoreys: {
		value: 3,
		unit: 'storeys',
		meaning: 'Initial frame height',
		rationale:
			'Holds the sketch: a ground module, the run, the gangway storey, and one module stacked above.',
		bounds: { min: 1, max: 8 }
	},
	stackAboveFrameStoreys: {
		value: 1,
		unit: 'storeys',
		meaning: 'Storeys a module stack may rise above the frame top',
		rationale:
			'Interpretation of the dashed frame in the sketch: vertical growth continues one storey on modules alone.'
	},
	moduleInsetM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Plan gap between a module and the frame lines of its bay',
		principle: 'FORM-5'
	},
	moduleHeadroomM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Gap between the module roof and the beam level above',
		principle: 'FORM-5'
	},
	moduleDeckThicknessM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Thickness of a run slab and a gangway deck',
		principle: 'FORM-6'
	},
	collarWidthRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Collar width as a share of the shared bay side',
		principle: 'FORM-5'
	},
	collarHeightRatio: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Collar height as a share of the module height',
		principle: 'FORM-5'
	},
	stackCollarRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Plan scale of the collar between two stacked modules',
		principle: 'FORM-5'
	},
	gangwayWidthRatio: {
		value: 0.4,
		unit: 'ratio',
		meaning: 'Gangway width as a share of the bay side it leaves from',
		rationale: 'Reads as a walkway, not as a floor, in the sketch.'
	},
	growthStubM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Length of the column stub above the frame top over an occupied top bay',
		rationale: 'Draws the dashed upward continuation of the sketch.'
	},
	plinthDepthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Depth of the parcel plinth below the column feet',
		principle: 'FORM-8'
	},
	ghostOpacity: {
		value: 0.12,
		unit: 'ratio',
		meaning: 'Fill opacity of an empty bay offered for growth',
		rationale: 'Visible enough to aim at, faint enough to keep the frame legible.'
	},
	clickSlopPx: {
		value: 6,
		unit: 'px',
		meaning: 'Largest pointer travel that still counts as a click on a bay',
		rationale: 'Separates a pick from an orbit drag, as on the material board.',
		bounds: { min: 0 }
	},
	cameraBearingRad: {
		value: Math.PI / 2 - Math.PI / 7,
		unit: 'rad',
		meaning: 'Camera bearing of the study',
		rationale: 'Looks across the line of bays, close to the side view of the sketch.'
	},
	cameraElevationRad: {
		value: Math.PI / 9,
		unit: 'rad',
		meaning: 'Camera elevation of the study',
		rationale: 'Low enough to read storeys as in the sketch, high enough to see the decks.'
	},
	collinearSine: {
		value: 1e-9,
		unit: 'ratio',
		meaning: 'Largest sine between two ring segments that still merge into one geometric side',
		rationale: 'Merges seam corners that lie on a straight cell side, exact up to rounding.'
	},
	oppositeMinCosine: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Least anti-parallel cosine of two outward normals that face each other',
		rationale:
			'Accepts the skewed opposite sides of trapezoid strips, rejects sides at 60° or more.'
	},
	fitFill: {
		value: 0.82,
		unit: 'ratio',
		meaning: 'Framing fill of the parcel on the stage',
		rationale: 'Leaves room for the growth stubs above the frame.'
	}
});

export const defaults = settingValues(settings);

/** Interpretations the sketch and the principles leave open, each a named choice. */
export const interpretations: Readonly<{
	support: 'frame-or-module-below';
	slab: 'every-module' | 'runs';
	gangway: 'opposite-sides';
	primaryBeams: 'boundary-and-rims';
	subdivision: 'strips';
}> = {
	/** Support: a bay inside the frame is carried by its beams (the ground bay by the plinth);
	 * above the frame top a module needs a module directly below. */
	support: 'frame-or-module-below',
	/** Slab: every module stands on the deck of its bay, so a run stands on one continuous slab.
	 * 'runs' keeps the deck only under modules that touch a module on the same storey. */
	slab: 'every-module',
	/** Gangway: an empty bay between two modules on opposite sides of the same storey. */
	gangway: 'opposite-sides',
	/** Primary members: every column, the parcel boundary beams and the beams that rim an occupied
	 * bay floor or roof (FORM-6). All other beams are hairlines. */
	primaryBeams: 'boundary-and-rims',
	/** Subdivision: frontage strips of the shared cell space (GRID-1), one bay per strip cell. */
	subdivision: 'strips'
};

/** The sketch as storeys per position along one line of bays: left stack, the empty bay the
 * gangway spans, middle stack, and the horizontal run. The left stack shares one storey with the
 * middle stack, so exactly one gangway derives; its top stands above a three-storey frame. */
export const sketchPreset: readonly (readonly number[])[] = [[2, 3], [], [0, 1, 2], [1], [1]];

/** Parcel samples offered on the page: one orthogonal, two irregular. */
export const parcelChoices = ['rectangle', 'trapezoid', 'ell'] as const;
