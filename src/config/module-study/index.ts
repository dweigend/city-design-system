import { defineSettings, settingValues } from '../setting';

/** Site, structural system and presentation defaults of the module study. */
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
	carrierLengthM: {
		value: 60,
		unit: 'm',
		meaning: 'Length of the carrier study site',
		rationale: 'Fits several rings or rows around the datum.'
	},
	carrierWidthM: {
		value: 48,
		unit: 'm',
		meaning: 'Width of the carrier study site',
		rationale: 'Fits several rings or rows around the datum.'
	},
	carrierCellSizeM: {
		value: 5,
		unit: 'm',
		meaning: 'Target cell size for the carrier study',
		principle: 'GRID-8'
	},
	carrierSeed: {
		value: 1201,
		unit: 'seed',
		meaning: 'Seed for the carrier study',
		rationale: 'Fixes the example across study sessions.'
	},
	levelToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Largest offset at which two joint heights still count as level',
		rationale: 'Allows the frame to spread a load among near-level floor joints.'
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

export const defaultPlanGrid = 'frontage-strip';
export const defaultLattice = 'box';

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
