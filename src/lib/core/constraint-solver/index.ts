/** Module: Resolves discrete cell constraints and field-guided port assemblies. */

// Existing cells and deliberate exclusions follow CITY-3 and GROW-2.
// Caller-supplied adjacency supports face-connected volumes in GROW-8.

export {
	/** Validates and detaches a directional grammar, or returns a declared validation failure. */
	defineAssemblyGrammar
} from './grammar';
export {
	/** Resolves a cell graph with a cumulative work budget and resumable search. */
	resolveCellConstraints
} from './cells';
export {
	/** Resolves a field-guided assembly with a cumulative work budget and resumable frontier. */
	resolvePortAssembly
} from './ports';
export {
	/** Defines a versioned cell solver that runs through dataflow Op.advance. */
	defineConstraintSolverOp,
	/** Defines a versioned port assembly operation with bound pure callbacks. */
	definePortAssemblyOp
} from './op';

export type {
	/** A named, typed and directed connection point on an archetype. */
	ModulePort,
	/** A positive-weight module archetype with its available ports. */
	ModuleArchetype,
	/** Address of a port on a declared archetype. */
	PortReference,
	/** An allowed ordered connection between two declared ports. */
	NeighborRule,
	/** Unordered archetype and directional compatibility declarations. */
	AssemblyGrammarSpec,
	/** Validated, versioned and detached assembly grammar. */
	AssemblyGrammar
} from './grammar';
export type {
	/** A cell with its optional frozen assignment or explicit exclusion. */
	ConstraintCell,
	/** A cell edge end with a direction and optional specific port selector. */
	CellEndpoint,
	/** One directional constraint between two cell endpoints. */
	CellEdge,
	/** Unordered cells and directed edges on an arbitrary adjacency graph. */
	CellConstraintGraph
} from './cell-graph';
export type {
	/** Limits and optional continuation for cell resolution. */
	CellConstraintOptions,
	/** The archetype assigned to one included cell. */
	CellAssignment,
	/** Stable assignments, explicit exclusions and the RNG position after a solve. */
	CellResolution
} from './cells';
export type {
	/** A caller-supplied open port with a stable instance ID. */
	SeedAssemblyPort,
	/** A frontier port from the seed or a placed module. */
	OpenAssemblyPort,
	/** A proposed attachment from an open instance port to an archetype port. */
	AssemblyCandidate,
	/** An accepted attachment with its zero-based position in the placement sequence. */
	AssemblyPlacement,
	/** Pure value reader of a finite nonnegative preference score; compare endpoints by key, not object identity. */
	AssemblyFieldReader,
	/** Pure value predicate for a blocked attachment; compare endpoints by key, not object identity. */
	AssemblyConflict,
	/** Matching callback revision, requested size, work limits and optional continuation. */
	PortAssemblyOptions
} from './port-input';
export type {
	/** Accepted attachments, open ports and the RNG position after assembly. */
	PortAssembly
} from './ports';
export type {
	/** An input validation diagnostic code. */
	SolverErrorCode,
	/** Complete versioned JSON data for resuming a solver. */
	SolverContinuation,
	/** Completion, contradiction, suspension or declared invalid input. */
	SolverResult
} from './slice';
export type {
	/** Grammar and optional depth bound passed to the cell solver operation. */
	ConstraintSolverParameters,
	/** Grammar and optional placement count passed to the port assembly operation. */
	PortAssemblyParameters
} from './op';
