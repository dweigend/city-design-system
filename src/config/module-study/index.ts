import { defineSettings, settingValues } from '../setting';

/** Site and presentation defaults of the module study. */
export const settings = defineSettings({
	recentSites: {
		value: 4,
		unit: 'entries',
		meaning: 'Recent addressed sites available to the study',
		rationale: 'Keeps a short series of lattice choices available when the reader switches back.'
	},
	recentRuns: {
		value: 8,
		unit: 'entries',
		meaning: 'Recent evaluated study settings and occupancy revisions',
		rationale: 'Retains common site and structure revisits with bounded memory.'
	},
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
	defaultStoreys: {
		value: 4,
		unit: 'storeys',
		meaning: 'Initial storeys of the address space above the parcels',
		principle: 'GRID-8'
	},
	minStoreys: {
		value: 1,
		unit: 'storeys',
		meaning: 'Smallest address space above the parcels',
		principle: 'GRID-8'
	},
	maxStoreys: {
		value: 32,
		unit: 'storeys',
		meaning: 'Tallest address space above the parcels',
		principle: 'GRID-8'
	},
	maxAddressCells: {
		value: 24000,
		unit: 'count',
		meaning: 'Largest number of addressed cells the study builds at once',
		rationale:
			'Hex × BCC at 32 storeys builds 38 720 cells in 3.2 GB and blanks the browser tab; free-quad × octet at 4 storeys (29 256 cells) still rendered.',
		bounds: { min: 1 }
	},
	defaultGrowthSteps: {
		value: 0,
		unit: 'count',
		meaning: 'Initial growth steps along the vertical core',
		rationale: 'The study opens on the editable manual preset.'
	},
	growthBranchStoreys: {
		value: 5,
		unit: 'storeys',
		meaning: 'Maximum height of the tallest lateral branch',
		rationale: 'Lower grounded neighbors form a base as the core grows above them.'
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
	nestedCarrierCellSizeM: {
		value: 12,
		unit: 'm',
		meaning: 'Target side of a carrier parcel in the nested study',
		rationale: 'The two study parcels are large enough to show their subdivisions and shared seam.'
	},
	carrierSeed: {
		value: 1201,
		unit: 'seed',
		meaning: 'Seed for the carrier study',
		rationale: 'Fixes the example across study sessions.'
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
	connectorEmbedM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Depth a connector or port marker reaches into the body it touches',
		rationale: 'Keeps connector ends out of the face planes, which removes seam flicker.'
	},
	carrierSectionMarginM: {
		value: 6,
		unit: 'm',
		meaning: 'Ground shown around either side of the occupied carrier footprint',
		rationale: 'Keeps subsurface details readable at model scale on broad carrier grids.'
	},
	bearingStratumDepthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Thickness of the upper soil band beneath the pads',
		principle: 'MAT-16'
	},
	lowerStratumDepthM: {
		value: 0.85,
		unit: 'm',
		meaning: 'Thickness of the darker soil band beneath the bearing stratum',
		principle: 'MAT-16'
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
	focusMarginM: {
		value: 3,
		unit: 'm',
		meaning: 'Margin around the occupied cells that the camera frames',
		rationale: 'Keeps the plinth edge under the house in view without framing the whole plot.',
		bounds: { min: 0 }
	},
	fitFill: {
		value: 0.82,
		unit: 'ratio',
		meaning: 'Framing fill of the occupied bodies on the stage',
		rationale: 'Leaves room above the top storey.'
	}
});

export const defaults = settingValues(settings);

export const defaultPlanGrid = 'frontage-strip';
export const defaultLattice = 'box';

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
