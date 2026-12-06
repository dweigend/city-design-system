/** Module: Composes seeded architecture fixtures and their editor on the body graph. */
export {
	/** Body graph registry extended with the sandbox study fixtures. */
	architectureStudyRegistry,
	/** Named library study graph recipes. */ architectureStudyRecipes,
	/** Creates an evaluator for body operations and study fixtures. */
	createArchitectureStudyEvaluator,
	/** Evaluates a study document with the extended registry. */
	readArchitectureStudyGraph,
	/** Evaluates surveyed terrain and organic growth through the registered study graph. */ readIntegratedSubsurfaceStudy
} from './registry';
export {
	/** Applies an inspector edit to an explicit or recipe placement. */
	createEditedStudyPlacementDoc,
	/** Reads the effective body placement and frame for the study inspector. */
	readStudyPlacementEdit
} from './placement-edit';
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
	/** Runs the sandbox house recipe for a decimal or text seed. */
	buildStudyHouse,
	/** Reads the complete evaluated result of a generated house. */
	readStudyHouseRun
} from './run-study-house';
export {
	/** Evaluates a seeded ensemble of locally framed bodies. */
	readFrameStudy,
	/** Evaluates the seeded pocket insertion study. */
	readSinkStudy,
	/** Evaluates the seeded span and its bearings. */
	readSpanStudy,
	/** Evaluates a seeded shell around captured cores. */
	readShellStudy,
	/** Evaluates seeded guests piercing a shell. */
	readPierceStudy
} from './run-body-study';
export {
	/** Supported local frame arrangements. */ frameStudyRules,
	/** Inputs for the frame ensemble. */
	type FrameStudyParams,
	/** An arrangement of local frames. */
	type FrameStudyRule
} from './frame-study';
export {
	/** Insertion controls in metres. */ sinkRanges,
	/** Depth, clearance and host choices for the sink study. */
	type SinkStudyParams
} from './sink-study';
export {
	/** Updates the fixture span topology when the editor switches its mode. */
	createSpanModeDoc
} from './span-mode';
export {
	/** Supported span modes. */ spanModes,
	/** Initial span mode in the span study. */
	defaultSpanMode,
	/** Reach range for the open span ensemble. */
	spanStudyReach,
	/** Mode, reach and obstruction choices for the span study. */
	type SpanStudyParams
} from './span-study';
export {
	/** Stable body ID of the study shell. */
	shellStudyBody,
	/** Supported shell core layouts. */ shellCores,
	/** A core layout for the shell. */
	type ShellCore,
	/** Layout, dimensions and guest choices for the shell. */
	type ShellStudyParams
} from './shell-study';
export {
	/** Supported pierce core layouts. */ pierceCores,
	/** Available policies for selecting pierce guests. */
	pierceSelections,
	/** A core layout for the pierce study. */
	type PierceCore,
	/** Policy for selecting which guests pierce the shell. */
	type PierceSelection,
	/** Layout, dimensions and selection choices for the pierce study. */
	type PierceStudyParams,
	/** Resolved guest and its insertion intent. */
	type PierceGuest
} from './pierce-study';
export {
	/** Creates an addressed study site from grid and lattice choices. */
	createSite,
	/** Creates the plan used by the sandbox studies. */
	createStudyPlan,
	/** Identifies the sandbox parcels and reference bodies in an addressed site. */
	readStudySite,
	/** Address dimensions and level cap shared by the module studies. */
	studySizing,
	/** Addressed site and its study references. */
	type Site
} from './study-site';
export {
	/** Builds the sandbox preset for a fixed addressed site. */
	createExample,
	/** Reads the initial occupancy and connections for the sandbox. */
	readStudyPreset,
	/** Occupancy and connections of the initial sandbox preset. */
	type StudyState
} from './study-preset';
export {
	/** Addressed storeys in the frame study. */ frameLevels,
	/** Frame study storey height in metres. */ frameStoreyM
} from './frame-study';
export { /** Sink study bay dimension in metres. */ sinkCellM } from './sink-study';
export {
	/** Stable graph operation ID of a study guest insertion. */ readStudyInsertId
} from './study-layout';

/** Whether a fitted gangway is high enough to require end seats in the frame study. */
export {
	/** Whether a fitted gangway is high enough to require end seats in the frame study. */
	readGangwayRaised,
	/** Reads the structural end seats of a frame result. */ readFrameSeats
} from './gangway-bearings';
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
export {
	/** Checks named study output port kinds before consuming their values. */
	validateOutputKinds
} from './study-results';
export {
	/** Creates a cached evaluator for addressed and complete study results. */
	createStudyRunner,
	/** External value and its cache revision. */
	type StudyBinding
} from './study-runner';
export {
	/** Identifies a study's effective executable document. */
	readExecutionKey,
	/** Finds every node contributing to a named output. */
	readLiveNodes,
	/** Reads the upstream subgraph for one named output. */
	readUpstreamDoc
} from './study-document';
export {
	/** Prepares canonical growth and memoizable occupied bodies. */
	readCanonicalOccupied,
	/** Evaluates the canonical downstream pipeline over already prepared bodies. */
	readOccupiedStudy,
	/** Evaluates the canonical downstream pipeline over a fixed addressed specimen. */
	readAddressedStudy,
	/** Resolved model and load case shared by graph and canonical execution. */
	type StudyResult
} from './study-execution';
export {
	/** Generates a house from versioned tectonic choices and the graph seed. */
	buildTestHouse,
	/** Versioned tectonic choices of one test house. */
	type TestHouseParameters
} from './tectonic-house-run';
export {
	/** Ordered catalogue of the procedural test house identities. */ testHouseIds,
	/** Structured facts, fixed rules, free parameters and signatures. */ testHouseSheets,
	/** Catalogue address of a procedural test house. */ type TestHouseId
} from './tectonic-sheets';
export {
	/** Generates the flat, ensemble or tower form through one graph recipe. */ buildThreeScale,
	/** Ordered scales of the shared tier recipe. */ tectonicScales,
	/** Scale and optional storey height. */ type ThreeScaleParameters
} from './tectonic-scale';
export {
	/** Solves the 250-cell layered neighborhood and measures its retained likeness. */ readLayeredNeighborhood
} from './tectonic-neighborhood';
export {
	/** Authored west tower rank in its intended order. */
	westRank,
	/** Authored front tower rank in its intended order. */
	frontRank,
	/** Authored portal ribs of the canopy. */
	portalRibs
} from './tectonic-pilot-openings';
