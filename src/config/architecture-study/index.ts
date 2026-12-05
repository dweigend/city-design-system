import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	specimenSlabDepthRatio: {
		value: 0.28,
		unit: 'ratio',
		meaning: 'Visible tray depth as a share of its reserved storey',
		rationale: 'Keeps thin cantilevers distinct from occupied boxes.'
	},
	specimenCollarEmbedM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Total collar embedment split between dock and core',
		principle: 'FORM-5'
	},
	specimenCollarWidthM: {
		value: 1.8,
		unit: 'm',
		meaning: 'Width of the visible docking collar',
		principle: 'FORM-5'
	},
	specimenCollarDepthM: {
		value: 0.28,
		unit: 'm',
		meaning: 'Height of the visible docking collar',
		principle: 'FORM-5'
	},
	specimenPanelWidthRatio: {
		value: 0.91,
		unit: 'ratio',
		meaning: 'Glazed panel width as a share of the host face',
		rationale: 'Preserves a visible mullion between neighboring panels.'
	},
	specimenPanelHeightRatio: {
		value: 0.82,
		unit: 'ratio',
		meaning: 'Glazed panel height as a share of the host face',
		rationale: 'Preserves a continuous rim at each storey.'
	},
	specimenPanelOffsetM: {
		value: 0.012,
		unit: 'm',
		meaning: 'Small normal offset between crown cladding and its backing',
		rationale: 'Prevents the two surfaces from sharing a depth plane.'
	},
	houseHeightM: {
		value: 14,
		unit: 'm',
		meaning: 'Initial house height',
		rationale: 'Shows the court at four nominal storeys.'
	},
	houseWidthM: {
		value: 28,
		unit: 'm',
		meaning: 'Initial requested house width',
		rationale: 'Starts the house near the depth of the base parcel.'
	},
	houseComplexity: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Initial house complexity',
		rationale: 'Reveals variation around the court.'
	},
	houseSeed: {
		value: 3,
		unit: 'seed',
		meaning: 'Initial house seed',
		rationale: 'Keeps the comparison repeatable.'
	},
	massingHeightM: {
		value: 24.5,
		unit: 'm',
		meaning: 'Fixed massing height',
		rationale: 'Provides several storeys for dissection.'
	},
	massingWidthM: {
		value: 32,
		unit: 'm',
		meaning: 'Fixed massing width',
		rationale: 'Makes the upper setback visible against the footprint.'
	},
	massingComplexity: {
		value: 0,
		unit: 'ratio',
		meaning: 'Fixed massing complexity',
		rationale: 'Isolates the effect of the massing operators.'
	},
	setbackStorey: {
		value: 3,
		unit: 'storeys',
		meaning: 'First setback storey',
		rationale: 'Keeps a solid base for the massing comparison.'
	},
	setbackDepth: {
		value: 1,
		unit: 'cells',
		meaning: 'Upper setback depth',
		rationale: 'Moves the upper volume one cell inward.'
	},
	porosityRatio: {
		value: 0.25,
		unit: 'ratio',
		meaning: 'Target massing porosity',
		rationale: 'Leaves a readable mass with terraces and passages.'
	},
	dissectionGapStepM: {
		value: 0.25,
		unit: 'm',
		meaning: 'Exploded view gap increment',
		rationale: 'Allows small adjustments between each storey.'
	},
	dissectionCutStep: {
		value: 5,
		unit: '%',
		meaning: 'Section depth increment',
		rationale: 'Makes the moving cut easy to read.'
	},
	dissectionCut: {
		value: 55,
		unit: '%',
		meaning: 'Initial section depth',
		rationale: 'Cuts through the middle of the house.'
	},
	parcelStoreys: {
		value: 10,
		unit: 'storeys',
		meaning: 'Vertical extent of the sample parcels',
		rationale: 'Fits the full height range of the comparison.'
	},
	hexParcelRadiusM: {
		value: 15,
		unit: 'm',
		meaning: 'Radius of the hexagonal parcel',
		rationale: 'Keeps its area comparable to the rectangle.'
	},
	dockingCarrierLevels: {
		value: 4,
		unit: 'storeys',
		meaning: 'Carrier height in levels',
		rationale: 'Exposes multiple faces for docking.'
	},
	dockingBearing: {
		value: Math.PI / 5,
		unit: 'rad',
		meaning: 'Face docking camera bearing',
		rationale: 'Shows the front and side faces.'
	},
	dockingElevation: {
		value: Math.PI / 8,
		unit: 'rad',
		meaning: 'Face docking camera elevation',
		rationale: 'Keeps the upper face partially visible.'
	},
	dockingFitFill: {
		value: 0.86,
		unit: 'ratio',
		meaning: 'Face docking framing fill',
		rationale: 'Leaves room around the docked modules.'
	},
	dockingSectionOffsetM: {
		value: -1,
		unit: 'm',
		meaning: 'Face docking cut plane offset',
		rationale: 'Cuts into the carrier frame.'
	},
	dockingFacingMin: {
		value: 0.22,
		unit: 'ratio',
		meaning: 'Minimum facing dot product',
		rationale: 'Chooses faces visible from the study view.'
	},
	dockingVerticalMax: {
		value: 0.95,
		unit: 'ratio',
		meaning: 'Maximum absolute vertical normal component',
		rationale: 'Favours side faces over the top and bottom.'
	},
	dockingWidthScale: {
		value: 1.35,
		unit: 'ratio',
		meaning: 'Room width relative to socket clearance',
		rationale: 'Leaves the surrounding face visible.'
	},
	dockingHeightScale: {
		value: 1.05,
		unit: 'ratio',
		meaning: 'Room height relative to socket clearance',
		rationale: 'Keeps the collar inside the face.'
	},
	dockingDepthScale: {
		value: 1.45,
		unit: 'ratio',
		meaning: 'Room depth relative to socket clearance',
		rationale: 'Projects the room far enough to read as attached.'
	},
	dockingMaxDepthM: {
		value: 2.8,
		unit: 'm',
		meaning: 'Maximum docked room depth',
		rationale: 'Prevents the room from dominating the carrier.'
	},
	dockingRoomLimit: {
		value: 5,
		unit: 'rooms',
		meaning: 'Room limit in the docking view',
		rationale: 'Keeps the lattice readable.'
	},
	dockingMemberWidthM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Visible carrier member thickness',
		rationale: 'Shows the lattice behind the rooms.'
	},
	frameRoomSeed: {
		value: 3,
		unit: 'seed',
		meaning: 'Plug-in room seed',
		rationale: 'Makes the room placement repeatable.'
	},
	canopyBandCount: {
		value: 3,
		unit: 'bands',
		meaning: 'Frontage band count',
		rationale: 'Shows multiple bands below the canopy.'
	},
	canopyBandHeightM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Height of each frontage band',
		rationale: 'Preserves a visible gap between bands.'
	},
	canopyBandPitchM: {
		value: 1.15,
		unit: 'm',
		meaning: 'Vertical pitch of frontage bands',
		rationale: 'Keeps the bands at a regular spacing.'
	},
	canopyPostHeightM: {
		value: 5,
		unit: 'm',
		meaning: 'Height of intermediate frontage posts',
		rationale: 'Supports the three frontage bands.'
	},
	canopyPostWidthM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Width of intermediate frontage posts',
		rationale: 'Keeps the survey points and bands legible.'
	},
	canopyGripPostWidthM: {
		value: 0.33,
		unit: 'm',
		meaning: 'Width of main canopy posts',
		rationale: 'Distinguishes primary and intermediate posts.'
	},
	canopyCreaseAngle: {
		value: Math.PI / 6,
		unit: 'rad',
		meaning: 'Membrane crease threshold',
		rationale: 'Keeps gentle membrane folds smooth.'
	},
	canopyTopLight: {
		value: 0.025,
		unit: 'lightness',
		meaning: 'Membrane top face offset',
		rationale: 'Keeps the canopy readable under diffuse light.'
	},
	canopyLitLight: {
		value: 0.005,
		unit: 'lightness',
		meaning: 'Membrane side light offset',
		rationale: 'Retains a quiet membrane color.'
	},
	sectionFillOpacity: {
		value: 0.12,
		unit: 'ratio',
		meaning: 'Opacity of the grade and excavated soil envelope',
		principle: 'MAT-16',
		rationale: 'The datum stays legible while the basement and bearing pads show through it.'
	},
	sectionStrokeOpacity: {
		value: 0.55,
		unit: 'ratio',
		meaning: 'Opacity of the edge along the exposed ground datum',
		principle: 'MAT-6'
	},
	sectionStrokePx: {
		value: 1,
		unit: 'px',
		meaning: 'Fine edge weight of the ground datum and soil strata',
		principle: 'MAT-4'
	},
	moduleGhostOpacity: {
		value: 0.12,
		unit: 'ratio',
		meaning: 'Fill opacity of an empty cell the module study offers for growth',
		rationale: 'Visible enough to aim at, faint enough to keep the modules legible.'
	},
	moduleGuideOpacity: {
		value: 0.22,
		unit: 'ratio',
		meaning: 'Line opacity of the module study grid guide',
		principle: 'GRID-8'
	},
	moduleGuideHiddenOpacity: {
		value: 0,
		unit: 'ratio',
		meaning: 'Share of the guide line opacity kept behind a module body',
		principle: 'GRID-8',
		rationale: 'The guide stays an aid: lines behind bodies are left out.'
	},
	moduleGuideStrokePx: {
		value: 1,
		unit: 'px',
		meaning: 'Line width of the module study grid guide',
		principle: 'GRID-8'
	},
	tubeJointIndex: {
		value: 2,
		unit: 'index',
		meaning: 'Vertex carrying the center sleeve joint',
		rationale: 'Shows the joint at the walkway break.'
	},
	tubeServiceOffsetM: {
		value: [1.25, 2.05],
		unit: 'm',
		meaning: 'Service offset from the walk in Y and Z',
		rationale: 'Keeps the water main beside and below the walkway.'
	},
	comparisonHeightsM: {
		value: [10.5, 17.5, 28],
		unit: 'm',
		meaning: 'Heights in the comparison grid',
		rationale: 'Shows low, middle and tall houses.'
	},
	comparisonComplexities: {
		value: [0, 0.5, 1],
		unit: 'ratio',
		meaning: 'Complexities in the comparison grid',
		rationale: 'Spans the available complexity range.'
	},
	styleComparisonHeightsM: {
		value: [10.5, 28],
		unit: 'm',
		meaning: 'Heights in the style comparison',
		rationale: 'Limits the matrix to two contrasting heights.'
	},
	styleComparisonComplexities: {
		value: [0.2, 1],
		unit: 'ratio',
		meaning: 'Complexities in the style comparison',
		rationale: 'Contrasts a restrained house with a complex one.'
	}
});

export const defaults = settingValues(settings);

/** Fixed specimen geometry in meters, in the same order as the studies. */
export const rectangleRing = [
	[0, 0],
	[20, 0],
	[20, 30],
	[0, 30]
] as const;

export const trapezoidRing = [
	[0, 0],
	[28, 0],
	[22, 24],
	[3, 26]
] as const;

export const triangleRing = [
	[0, 0],
	[34, 0],
	[14, 30]
] as const;

export const ellRing = [
	[0, 0],
	[32, 0],
	[32, 14],
	[14, 14],
	[14, 30],
	[0, 30]
] as const;

export const dockingRing = [
	[-6, -3, 0],
	[0, -6, 0],
	[6, -3, 0],
	[6, 3, 0],
	[0, 6, 0],
	[-6, 3, 0]
] as const;

export const frameSpec = {
	id: 'stock-span',
	start: [0, 0],
	end: [20, 0],
	stations: [{ id: 'court', offsetM: 10 }],
	widthM: 6,
	deckZ: 8,
	roofs: [
		{
			id: 'roof',
			hostId: 'west',
			outline: [
				[-4, -4],
				[4, -4],
				[4, 4],
				[-4, 4]
			],
			roofZ: 5,
			foundationZ: -1
		},
		{
			id: 'roof',
			hostId: 'east',
			outline: [
				[16, -4],
				[24, -4],
				[24, 4],
				[16, 4]
			],
			roofZ: 6,
			foundationZ: -1
		}
	]
} as const;

export const frameHosts = [
	['west', [0, 0, 2.5], [8, 8, 5]],
	['east', [20, 0, 3], [8, 8, 6]]
] as const;

export const canopyGrips = {
	id: 'canopy',
	corners: [
		{ id: 'south-west', position: [-10, -4, 10] },
		{ id: 'south-east', position: [10, -4, 6] },
		{ id: 'north-east', position: [10, 4, 10] },
		{ id: 'north-west', position: [-10, 4, 6] }
	],
	edgeGrips: [
		{ id: 'south-edge', position: [0, -4, 6.4] },
		undefined,
		{ id: 'north-edge', position: [0, 4, 6.4] },
		undefined
	]
} as const;

export const frontage = [
	{ id: 'west', position: [-10, -4, 2.3] },
	{ id: 'west-bay', position: [-3, -4, 2.3] },
	{ id: 'east-bay', position: [4, -4, 2.3] },
	{ id: 'east', position: [10, -4, 2.3] }
] as const;

export const canopyPlatform = { center: [0, 0, 0.25], size: [21.6, 9.6, 0.5] } as const;

export const walkwayLine = [
	[-12, 0, 5],
	[-6, 0, 5],
	[0, 1, 5.3],
	[6, 1, 5.6],
	[12, 0, 5.6]
] as const;

export const tubeSupports = [
	['west-abutment', [-13.5, 0, 2.05], [3, 5, 4.1]],
	['east-abutment', [13.5, 0, 2.35], [3, 5, 4.7]],
	['center-pier', [0, 1.6, 1.9], [0.65, 0.65, 3.8]]
] as const;

/** Theme palette tokens for the ground section and its structures (MAT-1, MAT-16). */
export const moduleSectionPalette = {
	grade: '--model-section-grade',
	upper: '--model-section-upper',
	lower: '--model-section-lower',
	foundation: '--model-section-pad',
	basement: '--model-section-room',
	edge: '--model-section-edge'
} as const;
