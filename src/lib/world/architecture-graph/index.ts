/** Module: Registers architecture operations and wires the addressed-site-to-gravity graph. */

export {
	/** Builds columns, lattice and addresses from a plan. */
	addressSpaceOp,
	/** Runs addressing while reusing spatial source tiles between sites. */
	createAddressSpaceRunner
} from './address-space';

export type {
	/** Lattice choice and dimensional parameters of an address-space node. */
	AddressSpaceParameters
} from './address-space';

export {
	/** Adds grounded branches along a vertical core without replacing occupied cells. */
	growAlongAxisOp,
	/** Inclusive limits of the growth step count. */
	growthStepRange,
	/** Clips a fill to the current address space and applies explicit edits. */
	readEditedOccupancy,
	/** Replacements and removals keyed by address. */
	type OccupancyEdits,
	/** Growth steps, branch height and optional anchor column. */
	type GrowthParameters
} from './grow-along-axis';

export {
	/** Defines an oriented port on a module face. */
	definePortOp,
	/** Finds compatible port pairs in catalog order. */
	matchPortsOp,
	/** Checks connector fit against its ends and occupancy. */
	checkClearanceOp,
	/** Fits placements and optional suggestions. */
	connectOp,
	/** Lays out bearings and resolves the structure and load case. */
	bearOp,
	/** Routes loads on a member graph. */
	gravityOp,
	/** Ordered registry of the seven architecture operations. */
	architectureGraph
} from './operations';

export type {
	/** Module owner and face address for an aperture. */
	DefinePortInput,
	/** Connector candidate and the occupied site it must fit. */
	ClearanceInput,
	/** Occupied structure site and fitted connections. */
	BearInput,
	/** Bearing layout and its resolved load case. */
	BearResult
} from './operations';

export {
	/** Registry for validation and execution of the canonical architecture pipeline. */
	architecturePipelineRegistry,
	/** Wires plan, occupancy and placements through addressing, connections, bearings and gravity. */
	createArchitecturePipelineDoc,
	/** Creates an architecture evaluator with a caller-owned cache and checkpoint driver. */
	createArchitectureGraphEvaluator,
	/** Runs an architecture graph through the shared core driver. */
	readArchitectureGraph
} from './pipeline';

export type {
	/** Settings for the plan, connection, and bearing stages. */
	ArchitecturePipelineParameters
} from './pipeline';

export {
	/** Lays an external stair (V2) between level ports and joins its load case. */
	externalStairOp,
	/** Figures of an external stair in display order. */
	externalStairFigures,
	/** Resolves an external stair from its level ports and adds it to the load case. */
	buildExternalStair,
	/** A side port of a module and the level of its face that a stair lands on. */
	type StairStop,
	/** A straight flight between two level ports or a zigzag through every stop. */
	type ExternalStairFigure,
	/** Stops, figure, width, plinth and rail of an external stair node. */
	type ExternalStairParameters,
	/** The occupied site, bearing layout and load case the stair joins. */
	type ExternalStairInput,
	/** The drawn run, its centerline and the extended load case. */
	type ExternalStairResult
} from './external-stair';

export {
	/** Mirrors each occupied ground floor into its attached basement cells. */
	readFoundedOccupancy,
	/** Derives the foundation slots from the lowest occupied footprints. */
	readFoundations
} from './foundations';

export {
	/** Reads the above-grade storeys that fit an address budget. */
	readAddressStoreyCap
} from './address-budget';

export {
	/** Generates a detached house through the architecture graph operations. */
	buildRandomHouse,
	/** Maps decimal and text tokens to a reproducible 32-bit seed. */
	readHouseSeed,
	/** The plan factory, dimensions and budget of the host sandbox. */
	type RandomHouseOptions,
	/** Address, graph inputs and evaluated load case of one generated house. */
	type RandomHouse
} from './random-house';

export {
	/** Occupies consecutive, independently addressed height bands. */
	heightBandsOp,
	/** Storey count and occupancy mask of one stable band. */
	type HeightBand,
	/** Ordered masks from the foundation upward. */
	type HeightBandsParameters
} from './height-bands';

export {
	/** Occupies a grounded core with side ports and explicit cantilever bearings. */
	coreDockOp,
	/** A dock's attachment height, direction and footprint. */
	type CoreAttachment,
	/** A core column and its dock definitions. */
	type CoreDockParameters,
	/** One actual module port keyed by its level and direction. */
	type CoreDockPort,
	/** The world-axis direction of a side port. */
	type DockDirection
} from './core-dock';

export type {
	/** Measurement references for a resolved sink. */
	BodySinkEvidence,
	/** Measurement references for a resolved pierce. */
	BodyPierceEvidence,
	/** Serializable dataflow invocation with operation-specific versioned parameters. */
	BodyModelNode,
	/** One measured planar surface in world metres with ordered outer and hole loops. */
	TaggedBodyFace,
	/** Headless geometry and design references consumed by projections and acceptance checks. */
	BodyModelGeometry
} from './body-model';

export {
	/** Wires explicit body placements into the shared pipeline. */
	createBodyPlacementDoc,
	/** Applies an inspector edit without rebuilding the published state chain. */
	createEditedPlacementDoc,
	/** Reads the placement and frame overrides that feed body publication. */
	readBodyPlacementEdit
} from './placement-doc';

export {
	/** Builds the occupied connection and structure views. */ createOccupiedSite
} from './occupied-site';
export {
	/** Adapts occupancy to connections and structure. */ occupiedSiteOp
} from './occupied-site';
export {
	buildStudyHouse,
	readFrameStudy,
	readSinkStudy,
	readSpanStudy,
	readShellStudy,
	readPierceStudy
} from './run-body-study';
export {
	/** Supported local frame arrangements. */ frameStudyRules,
	type FrameStudyParams,
	type FrameStudyRule
} from './frame-study';
export {
	/** Insertion controls in metres. */ sinkRanges,
	type SinkStudyParams
} from './sink-study';
export {
	/** Supported span modes. */ spanModes,
	defaultSpanMode,
	type SpanStudyParams
} from './span-study';
export {
	shellStudyBody,
	/** Supported shell core layouts. */ shellCores,
	type ShellCore,
	type ShellStudyParams
} from './shell-study';
export {
	/** Supported pierce core layouts. */ pierceCores,
	pierceSelections,
	type PierceCore,
	type PierceSelection,
	type PierceStudyParams,
	type PierceGuest
} from './pierce-study';
export { createSite, createStudyPlan, readStudySite, studySizing, type Site } from './study-site';
export { createExample, readStudyPreset, type StudyState } from './study-preset';
export {
	/** Addressed storeys in the frame study. */ frameLevels,
	/** Frame study storey height in metres. */ frameStoreyM
} from './frame-study';
export { /** Sink study bay dimension in metres. */ sinkCellM } from './sink-study';

/** Stable graph operation ID of a study guest insertion. */
export { readStudyInsertId } from './study-layout';

/** Whether a fitted gangway is high enough to require end seats in the frame study. */
export { readGangwayRaised } from './gangway-bearings';

export {
	/** Every registered operation with its editor label, palette parameters and editable fields. */
	listArchitectureNodes,
	/** The editor description of one registered operation. */
	readNodeDescription,
	/** The editable parameters of a node with their current values. */
	readNodeParameters,
	/** A copy of a node with one validated parameter set. */
	createEditedNode,
	/** A readable node title from its operation label and subject. */
	readNodeLabel,
	/** A new node of a registered operation with its palette parameters. */
	createArchitectureNode,
	/** One editable scalar in a node's parameters, addressed by its path. */
	type NodeParameterSpec,
	/** A parameter spec with its ID and current value. */
	type NodeParameter,
	/** Label, palette parameters and editable fields of one operation. */
	type NodeDescription
} from './node-catalog';
