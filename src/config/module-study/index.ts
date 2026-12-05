import { defineSettings, joinSettings, settingValues } from '../setting';

import { frameStudySettings } from './frames';
import { sinkStudySettings } from './sinks';
import { spanStudySettings } from './spans';
import { shellStudySettings } from './shells';
import { pierceStudySettings } from './pierces';

/** Site and presentation defaults of the module study. */
const studySettings = defineSettings({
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
	storeyStep: {
		value: 1,
		unit: 'storeys',
		meaning: 'Step of every storey and growth-step control in the graph editor',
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
		value: 3,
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
	addressEnvelopeOpacity: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Line opacity of the outline that shows the height of the address space',
		principle: 'GRID-8',
		rationale:
			'A little stronger than the grid guide, so the storey limit reads above the house without competing with it (#296).'
	},
	addressEnvelopeStrokePx: {
		value: 1,
		unit: 'px',
		meaning: 'Line width of the address height outline',
		principle: 'GRID-8'
	},
	clickSlopPx: {
		value: 6,
		unit: 'px',
		meaning: 'Largest pointer travel that still counts as a click',
		rationale: 'Separates a pick from an orbit drag, as on the material board.',
		bounds: { min: 0 }
	},
	stairControlWidthM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Width an external stair node shows when its own width is missing or out of range',
		rationale: 'Matches the default external stair width (#205).'
	},
	stairControlMinM: {
		value: 1,
		unit: 'm',
		meaning: 'Narrowest external stair the node inspector offers',
		rationale: 'One person passes; narrower flights stop reading as a stair.'
	},
	stairControlMaxM: {
		value: 3,
		unit: 'm',
		meaning: 'Widest external stair the node inspector offers',
		rationale: 'Wider runs read as a terrace, not as a stair beside the facade.'
	},
	stairControlStepM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Editing increment of the external stair width',
		rationale: 'Fine enough to fit a stair against a facade.'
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
		value: 1,
		unit: 'm',
		meaning:
			'Margin around the resolved bodies, offered lattice cells and plinth that the camera frames',
		rationale:
			'Keeps roofs, lattice cells and the plinth edge off the stage border without framing the whole plot.',
		bounds: { min: 0 }
	},
	cellFocusMarginM: {
		value: 3,
		unit: 'm',
		meaning: 'Margin around the occupied cells that frames a test-house specimen',
		rationale: 'Keeps the plinth edge under the house in view without framing the whole plot.',
		bounds: { min: 0 }
	},
	showcaseCoreReachM: {
		value: 5.5,
		unit: 'm',
		meaning:
			'Largest distance from the datum to a column centre in the core of the carrier showcase',
		rationale:
			'Takes the four central squares, the central hexagon or the inner ring of polar sectors.'
	},
	showcaseRingReachM: {
		value: 11,
		unit: 'm',
		meaning:
			'Largest distance from the datum to a column centre in the ring of the carrier showcase',
		rationale: 'Adds the first ring of neighbours, with the diagonal squares, around every core.'
	},
	fitFill: {
		value: 0.82,
		unit: 'ratio',
		meaning: 'Framing fill of the occupied bodies on the stage',
		rationale: 'Leaves room above the top storey.'
	}
});

export const settings = joinSettings(
	studySettings,
	frameStudySettings,
	sinkStudySettings,
	spanStudySettings,
	shellStudySettings,
	pierceStudySettings
);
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

/** One showcase on a carrier site. The core and the ring are plan columns whose centres lie
 * within `showcaseCoreReachM` and `showcaseRingReachM` of the datum; each becomes one module
 * rising the given storeys. A crown keeps only the cells whose centre lies at or below
 * `peakM - slope * d`, so the cell facets of the lattice shape the skyline (FORM-12), and the
 * tiers join into one module.
 * `d` is the distance from the datum, or the signed run along `axis` for a ramp. */
export type CarrierShowcase = Readonly<{
	core: number;
	ring?: number;
	crown?: Readonly<{ peakM: number; slope: number; axis?: readonly [number, number] }>;
}>;

/** Prisms vary the ratio of core and ring: a stepped tower, a braced courtyard ring, a tower
 * on a podium and a low crown; a level crown leaves the antiprism its pyramids over
 * the plan corners; the diagrid ring stops one storey early so its frustums form the eaves; a
 * tree stands on its own feet. Spatial lattices
 * are cut by cones and ramps of different pitch so each crystal shows its own facets. */
export const carrierShowcases: Readonly<Record<string, CarrierShowcase>> = {
	box: { core: 4, ring: 2 },
	braced: { core: 2, ring: 4 },
	centered: { core: 4, ring: 1 },
	tetrahedral: { core: 3, ring: 1 },
	antiprism: { core: 4, ring: 4, crown: { peakM: 9.7, slope: 0 } },
	diagrid: { core: 4, ring: 3 },
	tree: { core: 4 },
	freudenthal: { core: 4, ring: 4, crown: { peakM: 7, slope: 0.75, axis: [1, 0] } },
	octet: { core: 4, ring: 4, crown: { peakM: 13, slope: 1.25 } },
	bcc: { core: 4, crown: { peakM: 6, slope: 0.8, axis: [0.6, -0.8] } },
	fcc: { core: 4, crown: { peakM: 12, slope: 0.8 } },
	'voronoi-3d': { core: 4, ring: 4, crown: { peakM: 13, slope: 1 } },
	octree: { core: 4, ring: 4, crown: { peakM: 8, slope: 0.6, axis: [-0.8, -0.6] } },
	'hex-prism': { core: 4, ring: 4, crown: { peakM: 14, slope: 1.2 } }
};

export { frameStudySettings, frameStudyDefaults } from './frames';
export { sinkStudyDefaults, sinkStudyLayout } from './sinks';

export { spanStudyDefaults, spanStudySettings, spanStudyLayout } from './spans';
export { shellStudyDefaults } from './shells';
export { pierceStudyDefaults } from './pierces';
