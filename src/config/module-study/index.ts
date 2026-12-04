import { defineSettings, settingValues } from '../setting';

/** Tunables of the module study: two parcels, an address space, module bodies, connections and
 * structural systems. */
export const settings = defineSettings({
	parcelWidthM: {
		value: 12,
		unit: 'm',
		meaning: 'Frontage width of each of the two study parcels',
		rationale: 'Two town lots side by side; wide enough for two strip columns each.'
	},
	parcelDepthM: {
		value: 18,
		unit: 'm',
		meaning: 'Depth of both study parcels from the street',
		rationale: 'Three strip rows deep, so a module can run along the shared seam.'
	},
	storeys: {
		value: 4,
		unit: 'storeys',
		meaning: 'Storeys of the address space above the parcels',
		principle: 'GRID-8'
	},
	studyStoreyHeightM: {
		value: 3,
		unit: 'm',
		meaning: 'Height of one storey and one lattice level',
		principle: 'GRID-8'
	},
	cornerQuadRounds: {
		value: 1,
		unit: 'count',
		meaning: 'Refinement rounds of the corner-quad plan grid',
		rationale: 'One round gives cells close to the size of the frontage strips.'
	},
	cornerKeyDecimals: {
		value: 3,
		unit: 'count',
		meaning: 'Decimals of a plan corner key; corners of both parcels within this rounding merge',
		rationale: 'Millimetre keys join the seam corners that both parcel grids compute.'
	},
	moduleInsetM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Gap between a module body and the faces of its cells',
		principle: 'FORM-5',
		rationale: 'Leaves room for the visible connector between two bodies.'
	},
	normalMergeCosine: {
		value: 0.999,
		unit: 'ratio',
		meaning: 'Least cosine of two face normals that count as one direction at a body corner',
		rationale: 'Coplanar faces of neighbouring cells of one body inset together.'
	},
	insetRegularization: {
		value: 1e-6,
		unit: 'ratio',
		meaning: 'Damping of the corner inset solve where fewer than three directions meet',
		rationale: 'Keeps the solve defined on a flat or edge corner, far below a millimetre.'
	},
	collarScaleRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Collar outline as a share of the shared face',
		principle: 'FORM-5'
	},
	gangwayWidthM: {
		value: 1.4,
		unit: 'm',
		meaning: 'Width of a gangway deck',
		rationale: 'Reads as a walkway, not as a floor.'
	},
	gangwayDeckThicknessM: {
		value: 0.25,
		unit: 'm',
		meaning: 'Thickness of a gangway deck',
		principle: 'FORM-6'
	},
	gangwayMaxSpanM: {
		value: 9,
		unit: 'm',
		meaning: 'Longest horizontal span between the two ports of a gangway',
		rationale: 'About one and a half plan cells: a gangway crosses one empty cell, not a block.'
	},
	levelToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Largest offset at which two heights or plan lines still count as the same',
		rationale: 'Joints of one floor and corners on the seam agree up to rounding.'
	},
	sideNormalMaxZ: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Largest vertical share of a face normal that still counts as a side',
		rationale: 'Accepts the leaning sides of antiprism cells, rejects floors and roofs.'
	},
	facingMinCosine: {
		value: 0.8,
		unit: 'ratio',
		meaning: 'Least cosine between a port normal and the direction to the port it faces',
		rationale: 'Two gangway ports must look at each other, not past each other.'
	},
	cellLoadKN: {
		value: 60,
		unit: 'kN',
		meaning: 'Nominal gravity load of one occupied cell',
		rationale: 'Order of a furnished storey cell; only the load path matters here.'
	},
	portMarkerRatio: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Size of the port marker as a share of its face',
		principle: 'FORM-5'
	},
	portMarkerDepthM: {
		value: 0.12,
		unit: 'm',
		meaning: 'Thickness of the port marker in front of its face',
		rationale: 'A thin tab that reads as a socket on the body, not as a part.'
	},
	plinthDepthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Depth of the parcel plinth below the ground',
		principle: 'FORM-8'
	},
	ghostOpacity: {
		value: 0.12,
		unit: 'ratio',
		meaning: 'Fill opacity of an empty cell offered for a module',
		rationale: 'Visible enough to aim at, faint enough to keep the modules legible.'
	},
	guideOpacity: {
		value: 0.22,
		unit: 'ratio',
		meaning: 'Line opacity of the grid guide',
		principle: 'GRID-8'
	},
	guideStrokePx: {
		value: 1,
		unit: 'px',
		meaning: 'Line width of the grid guide',
		principle: 'GRID-8'
	},
	clickSlopPx: {
		value: 6,
		unit: 'px',
		meaning: 'Largest pointer travel that still counts as a click',
		rationale: 'Separates a pick from an orbit drag, as on the material board.',
		bounds: { min: 0 }
	},
	cameraBearingRad: {
		value: Math.PI / 2 - Math.PI / 7,
		unit: 'rad',
		meaning: 'Camera bearing of the study',
		rationale: 'Looks along the shared seam, close to the side view of the sketch.'
	},
	cameraElevationRad: {
		value: Math.PI / 6,
		unit: 'rad',
		meaning: 'Camera elevation of the study',
		rationale: 'High enough to see across the seam into both parcels.'
	},
	fitFill: {
		value: 0.82,
		unit: 'ratio',
		meaning: 'Framing fill of the parcels on the stage',
		rationale: 'Leaves room above the top storey.'
	}
});

export const defaults = settingValues(settings);

/** Interpretations the principles leave open, each a named choice. */
export const interpretations: Readonly<{
	body: 'rigid';
	growth: 'face-neighbours';
	merge: 'selected-neighbour';
	frame: 'columns-under-modules';
	bearing: 'ground-or-module-below';
	collarFunction: 'load-on-caps';
	rights: 'shared-groups';
}> = {
	/** Body: a module is one rigid body; one bearing carries all its cells (FORM-12). */
	body: 'rigid',
	/** Growth: empty cells across a face of a module are offered; with no module, every ground
	 * cell. */
	growth: 'face-neighbours',
	/** Merge: a clicked empty cell joins the selected module when they share a face and the
	 * building rights permit; otherwise it starts a new module. */
	merge: 'selected-neighbour',
	/** Frame: the frame system keeps the lattice members of every plan column holding a module,
	 * from the ground up to its highest module (FORM-8). */
	frame: 'columns-under-modules',
	/** Stack: a body bears on the ground or on another body directly below it. */
	bearing: 'ground-or-module-below',
	/** A collar on a floor or roof face transfers load, a collar on a side is a passage. */
	collarFunction: 'load-on-caps',
	/** Rights: a module may span parcels listed together in one shared building-rights group. */
	rights: 'shared-groups'
};

/** Plan grids of the study: catalog IDs of `cellSubgridCatalog`. */
export const planGridChoices = ['frontage-strip', 'corner-quad'] as const;

/** Spatial lattices of the study: IDs of the city-volume lattice catalog. */
export const latticeChoices = ['box', 'antiprism'] as const;

/** Structural systems of the study. */
export const systemChoices = ['frame', 'stack'] as const;

/** The fixed example as plan positions along the shared seam, counted from the street, and
 * storeys. `span` crosses the seam over two storeys of both parcels with shared rights; `float`
 * hangs beside it with nothing below, carried by the frame only. */
export const examplePreset = {
	westBase: { seam: 0, side: 'west', storeys: [0] },
	eastBase: { seam: 0, side: 'east', storeys: [0] },
	span: { seam: 0, side: 'both', storeys: [1, 2] },
	float: { seam: 1, side: 'west', storeys: [1] },
	tower: { seam: 2, side: 'east', storeys: [0, 1] }
} as const;
