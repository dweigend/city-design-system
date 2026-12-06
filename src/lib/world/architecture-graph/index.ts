/** Module: Registers architecture operations and wires the addressed-site-to-gravity graph. */
export {
	/** Builds columns, lattice and addresses from a plan. */ addressSpaceOp,
	/** Runs addressing while reusing spatial source tiles between sites. */ createAddressSpaceRunner
} from './address-space';
export type {
	/** Lattice choice and dimensional parameters of an address-space node. */ AddressSpaceParameters
} from './address-space';
export {
	/** Adds grounded branches along a vertical core without replacing occupied cells. */ growAlongAxisOp,
	/** Inclusive limits of the growth step count. */ growthStepRange,
	/** Clips a fill to the current address space and applies explicit edits. */ readEditedOccupancy,
	/** Replacements and removals keyed by address. */ type OccupancyEdits,
	/** Growth steps, branch height and optional anchor column. */ type GrowthParameters
} from './grow-along-axis';
export {
	/** Defines an oriented port on a module face. */ definePortOp,
	/** Finds compatible port pairs in catalog order. */ matchPortsOp,
	/** Checks connector fit against its ends and occupancy. */ checkClearanceOp,
	/** Fits placements and optional suggestions. */ connectOp,
	/** Lays out bearings and resolves the structure and load case. */ bearOp,
	/** Routes loads on a member graph. */ gravityOp,
	/** Ordered registry of the seven architecture operations. */ architectureGraph,
	/** Foundational architecture operations, in registry order. */ architectureBaseOps
} from './operations';
export type {
	/** Module owner and face address for an aperture. */ DefinePortInput,
	/** Connector candidate and the occupied site it must fit. */ ClearanceInput,
	/** Occupied structure site and fitted connections. */ BearInput,
	/** Bearing layout and its resolved load case. */ BearResult
} from './operations';
export {
	/** Registry for validation and execution of the canonical architecture pipeline. */ architecturePipelineRegistry,
	/** Additional pipeline and body operations, in registry order. */ architecturePipelineOps,
	/** Creates an architecture evaluator with a caller-owned cache and checkpoint driver. */ createArchitectureGraphEvaluator,
	/** Runs an architecture graph through the shared core driver. */ readArchitectureGraph
} from './pipeline';
export {
	/** Wires plan and occupancy through addressing, connections, bearings and gravity. */ createArchitecturePipelineDoc,
	/** Settings for the plan, connection and bearing stages. */ type ArchitecturePipelineParameters
} from './pipeline-document';
export {
	/** Lays an external stair (V2) between level ports and joins its load case. */ externalStairOp,
	/** Figures of an external stair in display order. */ externalStairFigures,
	/** Resolves an external stair from its level ports and adds it to the load case. */ buildExternalStair,
	/** A side port of a module and the level of its face that a stair lands on. */ type StairStop,
	/** A straight flight between two level ports or a zigzag through every stop. */ type ExternalStairFigure,
	/** Stops, figure, width, plinth and rail of an external stair node. */ type ExternalStairParameters,
	/** The occupied site, bearing layout and load case the stair joins. */ type ExternalStairInput,
	/** The drawn run, its centerline and the extended load case. */ type ExternalStairResult
} from './external-stair';
export {
	/** Mirrors each occupied ground floor into its attached basement cells. */ readFoundedOccupancy,
	/** Derives the foundation slots from the lowest occupied footprints. */ readFoundations
} from './foundations';
export {
	/** Reads the above-grade storeys that fit an address budget. */ readAddressStoreyCap
} from './address-budget';
export {
	/** Occupies consecutive, independently addressed height bands. */ heightBandsOp,
	/** Storey count and occupancy mask of one stable band. */ type HeightBand,
	/** Ordered masks from the foundation upward. */ type HeightBandsParameters
} from './height-bands';
export {
	/** Occupies a grounded core with side ports and explicit cantilever bearings. */ coreDockOp,
	/** A dock's attachment height, direction and footprint. */ type CoreAttachment,
	/** A core column and its dock definitions. */ type CoreDockParameters,
	/** One actual module port keyed by its level and direction. */ type CoreDockPort,
	/** The world-axis direction of a side port. */ type DockDirection
} from './core-dock';
export type {
	/** Measurement references for a resolved sink. */ BodySinkEvidence,
	/** Measurement references for a resolved pierce. */ BodyPierceEvidence,
	/** Serializable dataflow invocation with operation-specific versioned parameters. */ BodyModelNode,
	/** One measured planar surface in world metres with ordered outer and hole loops. */ TaggedBodyFace,
	/** Headless geometry and design references consumed by projections and acceptance checks. */ BodyModelGeometry
} from './body-model';
export {
	/** Wires explicit body placements into the shared pipeline. */ createBodyPlacementDoc,
	/** Applies an inspector edit without rebuilding the published state chain. */ createEditedPlacementDoc,
	/** Reads the placement and frame overrides that feed body publication. */ readBodyPlacementEdit,
	/** Reads the state chain feeding an explicit publication. */ readPlacementChain,
	/** Reads the value resolved at a node input. */ readPlacementInput,
	/** Checks whether an explicit frame is referenced by other nodes. */ readFrameSharing
} from './placement-doc';
export {
	/** Builds the occupied connection and structure views. */ createOccupiedSite
} from './occupied-site';
export {
	/** Adapts occupancy to connections and structure. */ occupiedSiteOp
} from './occupied-site';
export {
	/** Declares the bodies read and written by a state operation. */ type BodyOperation
} from './body-access';
export {
	/** Starts the immutable body state from the occupied site. */ bodyStateOp,
	/** Composes and records one local frame. */ bodyFrameOp,
	/** Fits an occupied body within its addressed cells. */ bodyPlacementOp,
	/** Validates the final body state and publishes geometry and resolved sites. */ placedSiteOp
} from './body-placement';
export {
	/** Applies one versioned insertion using its graph author ID. */ buildBodyInsertion,
	/** Cuts a pocket or through opening for an inserted body. */ bodyInsertOp
} from './body-insert';
export {
	/** Captures the selected bodies and builds an independent outer shell. */ bodyShellOp
} from './body-shell';
export {
	/** Fits a deck, tube or stair, with landings and bearings. */ bodySpanOp
} from './body-span';
export {
	/** Builds a vertical member between two resolved seats. */ bodySupportOp
} from './body-support';
export {
	/** Tests overlap of two closed material meshes. */ readSolidOverlap
} from './solid-clearance';
export {
	/** Shared defaults for addressing and library operation parameters. */ graphDefaults
} from '../../../config/architecture-growth';
export {
	/** A parameter specification for each library operation, in registry order. */ architectureNodeSpecs
} from './parameter-specs';
export {
	/** Preconditions for sink and pierce anchors. */ boxInsertDescription
} from './body-parameter-specs';
export {
	/** Creates a named choice parameter at the supplied path. */ createChoiceParameter,
	/** Reads the final component of an encoded identifier for display. */ readShortId,
	/** Creates a named numeric parameter with its unit and range. */ createNumberParameter,
	/** Creates a named boolean parameter at the supplied path. */ createToggleParameter,
	/** Editable parameters and defaults for an operation. */ type NodeDescription,
	/** One scalar with a stable ID and its resolved value. */ type NodeParameter,
	/** The settings for an editable scalar. */ type NodeParameterSpec,
	/** Property names and array offsets for reaching a parameter. */ type Path
} from './parameter-fields';
export {
	/** Ordered material slots shared by architecture geometry and scene projections. */ architectureSlots,
	/** One material slot on architecture geometry. */ type ArchitectureSlot,
	/** Interactive and diagnostic tags that can override a part's surface. */ type ArchitecturePartState
} from './slots';
export {
	/** Adds a convex prism without reserving any addressed cell. */ bodyFreeOp,
	/** Adds one continuous folded plate with independent identity. */ bodyRibbonOp
} from './physical-body-ops';
export {
	/** Cuts a named, addressable void while preserving host material and surviving ports. */ bodyHollowOp
} from './body-hollow';
export {
	/** Records a group of polar or progressively twisted frames. */ polarFrameOp,
	/** Computes ordered frame parameters from a polar and twist rule. */ buildPolarFrames,
	/** Converts an angle and radius to a translation with optional rise. */ readPolarOffset,
	/** Returns interpolated twist about the middle of a sequence. */ readTwistYaw
} from './polar-frame';
export {
	/** Creates a named moment path and checks projection against supporting depth. */ bodyCantileverOp,
	/** Creates a tension hanger from an attached body to the bearing above it. */ bodySuspendOp
} from './body-hanger';
export {
	/** Uses for an authored architectural hollow. */ hollowKinds,
	/** A possible use for an architectural hollow. */ type HollowKind,
	/** Body, use and shape of an addressed hollow. */ type HollowParameters,
	/** Members, parent and angular progression of a polar rule. */ type PolarFrameParameters,
	/** Seat, bearing and optional cantilever axis and ratio limit. */ type BodyBearingParameters
} from './physical-parameters';
export {
	/** Solves constraints and publishes explicit addressed occupancy changes. */ constraintSolveOp
} from './constraint-solve';
export type {
	/** A graph body operation with explicit owner keys and authored parameters. */ BodyExtensionNode
} from './body-model';
export type {
	/** Occupancy change at one address, with null for absence. */ OccupancyDelta,
	/** An occupancy action for a resolved archetype. */ ConstraintEffect,
	/** Destination and adjacent source owners of a stepped cell union. */ ConstraintMerge
} from './constraint-edits';

/** Immutable placed bodies, frames, cuts and attachments in a graph run. */
export type { BodyState } from './body-state';

/** Grammar, addressed solver input and occupancy effects. */
export type { ConstraintSolveParameters } from './constraint-input';
/** Surveys terrain and applies underground works and stable cultural addresses. */
export { subsurfaceSiteOp } from './subsurface-ops';
/** Merges or renews addressed volume records with their material reserve. */
export { volumePassportOp } from './volume-ops';
export {
	/** Places branching vegetation with terrain and clearance constraints. */ branchingVegetationOp,
	/** Colonizes addressed roofs and facades with an explicit step budget. */ surfaceColonizationOp
} from './plant-ops';
export {
	/** Seats load-carrying root cores in competent rock. */ rootDownOp,
	/** Subdivides vacant addressed frontier cells. */ divideTissueOp,
	/** Grows ranked sprouts using golden-angle phyllotaxis. */ sproutSpiralOp,
	/** Grows an exposed shoot toward light. */ reachForLightOp,
	/** Routes clearance-checked resource links between frontier points and sinks. */ forageNetworkOp,
	/** Recovers stock and consumes reserves to grow addressed volumes. */ digestAndFruitOp
} from './organic-ops';
export {
	/** Derives surveyed works from the same addressed occupancy and bearing pads as the body pipeline. */ readFoundedSubsurfaceSpec
} from './subsurface-foundations';
