import type { Random, RandomState } from '../random';

/** The value of a successful operation or its declared failure. */
export type Result<T, Code extends string = string> =
	Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: Code; message: string }>;

/** The address of a port on a node. */
export type Endpoint = Readonly<{ node: string; port: string }>;

/** Names of the input and output ports of an operation. */
export type Ports = Readonly<{ inputs: readonly string[]; outputs: readonly string[] }>;

/** A named operation port with a graph-level kind and optional value. */
export type PortSpec<K extends string = string> = Readonly<{
	name: string;
	kind: K;
	optional?: boolean;
}>;

/** Reproduction key for one node evaluation. */
export type RunKey = Readonly<{
	nodeId: string;
	inputRevision: string;
	generatorVersion: string;
	seed: number;
}>;

/** Context for a node run. Repeated requests for a domain address share one live stream. */
export type NodeExecutionContext = Readonly<{
	runKey: RunKey;
	deriveRandom(domainAddress: string): Random;
}>;

/** Cumulative step limit and maximum steps per call, both positive safe integers. */
export type StepBudget = Readonly<{ stepLimit: number; sliceSteps: number }>;

/** Completion, suspension, or declared error from a step driver. */
export type AdvanceResult<O, C, Code extends string = string> =
	| Readonly<{ status: 'complete'; output: O; stepsUsed: number }>
	| Readonly<{ status: 'paused'; continuation: C; stepsUsed: number }>
	| Readonly<{ status: 'budget-exhausted'; continuation: C; stepsUsed: number }>
	| Readonly<{ status: 'error'; code: Code; message: string }>;

/** Runs a bounded slice. The first call receives undefined and later calls receive the saved state.
 * stepsUsed counts this call's work. Budget limits apply cumulatively to the active node.
 * A paused operation must make progress. Slice size may change without changing the result. */
export type Advance<I, P, O, S = unknown, C = S> = (
	input: I,
	parameters: P,
	state: S | C | undefined,
	budget: StepBudget,
	context: NodeExecutionContext
) => AdvanceResult<O, C>;

/** A pure operation with a direct entry point and optional graph execution hooks.
 * Port specs annotate the existing names. Unannotated ports accept any kind.
 * Graph calls prefer advance, then runWithContext, then run. Version defaults to '1'.
 * Checkpoints carry detached data. The default preserves references among plain records, dense
 * lists, maps, and sets and supports scalar values including undefined. Use a codec to restore domain objects with methods
 * or private metadata. Codecs rebind completed output without running the operation again. */
export type Op<I, O, P, Code extends string = string, S = unknown, C = S> = Readonly<{
	id: string;
	ports: Ports;
	portSpecs?: Readonly<{ inputs: readonly PortSpec[]; outputs: readonly PortSpec[] }>;
	version?: string;
	run: (input: I, parameters: P) => Result<O, Code>;
	runWithContext?: (input: I, parameters: P, context: NodeExecutionContext) => Result<O, Code>;
	advance?: Advance<I, P, O, S, C>;
	checkpoint?: Readonly<{
		save(output: O): unknown;
		restore(snapshot: unknown, input: I, parameters: P): O;
		/** Optionally captures an in-memory result independently of the serialized codec.
		 * Capture must isolate producer-owned mutable data. Each read must return a fresh,
		 * run-owned result and rebind references to the supplied input when required. */
		memoize?(output: O): (input: I, parameters: P) => O;
	}>;
}>;

export type RegisteredOp = Omit<Op<never, unknown, never>, 'advance'> &
	Readonly<{ advance?: (...args: never[]) => AdvanceResult<unknown, unknown> }>;
export type OpRegistry = Readonly<{ get(id: string): RegisteredOp | undefined }>;
export type RuntimeOp = Op<unknown, unknown, unknown>;

/** One operation invocation and its optional editor position in a graph document. */
export type GraphNode = Readonly<{
	id: string;
	op: string;
	params?: unknown;
	position?: Readonly<{ x: number; y: number }>;
}>;

/** One writer from an output port to an input port. */
export type GraphEdge = Readonly<{ id: string; from: Endpoint; to: Endpoint }>;

/** A named external input bound to a specific node port. One ID may feed several ports. */
export type GraphInputSpec = Readonly<{ id: string; to: Endpoint; kind?: string }>;

/** Versioned graph wiring and parameters. Nodes, edges, and input declarations are unordered. */
export type GraphDoc = Readonly<{
	format: 'dataflow/1';
	nodes: readonly GraphNode[];
	edges: readonly GraphEdge[];
	inputs?: readonly GraphInputSpec[];
	outputs: Readonly<Record<string, Endpoint>>;
}>;

/** Declared document and wiring errors. */
export type GraphDocErrorCode =
	| 'invalid-document'
	| 'unsupported-version'
	| 'invalid-parameters'
	| 'duplicate-node'
	| 'duplicate-edge'
	| 'duplicate-input'
	| 'unknown-op'
	| 'dangling-endpoint'
	| 'unknown-port'
	| 'port-type-mismatch'
	| 'duplicate-input-binding'
	| 'missing-input'
	| 'self-loop'
	| 'cycle';

/** Declared errors produced by the graph evaluator. Operations may declare their own codes. */
export type GraphRunErrorCode =
	| 'contradiction'
	| 'invalid-budget'
	| 'invalid-continuation'
	| 'invalid-checkpoint'
	| 'invalid-input'
	| 'invalid-seed'
	| 'operation-error'
	| 'budget-exhausted';

export type GraphAddress = Readonly<{
	nodeId?: string;
	edgeId?: string;
	port?: string;
	inputId?: string;
	outputName?: string;
}>;

export type GraphFailure<Code extends string = GraphRunErrorCode | GraphDocErrorCode> = Readonly<{
	ok: false;
	code: Code;
	message: string;
}> &
	GraphAddress;

/** Runtime values and their caller-owned revisions, bound by graph input ID.
 * Values must be plain data and are cloned together per run. Change revisions when input behavior changes. */
export type GraphInputs = Readonly<Record<string, Readonly<{ revision: string; value: unknown }>>>;

/** Bindings and optional signed or unsigned 32-bit seed for a graph run. */
export type GraphOptions = Readonly<{ inputs?: GraphInputs; seed?: number }>;

/** Named graph outputs and complete node results. Data containers are detached.
 * Codec results are restored from detached data. Opaque results without codecs are recomputed. */
export type GraphEvaluation = Readonly<{
	outputs: Readonly<Record<string, unknown>>;
	nodes: Readonly<Record<string, unknown>>;
	order: readonly string[];
}>;

type CompletedNode = Readonly<{ stepsUsed: number; output: unknown }>;

export type ActiveNode = Readonly<{
	stepsUsed: number;
	state: unknown;
	random: readonly (readonly [string, RandomState])[];
}>;

/** JSON checkpoint bound to a graph, operation versions, input revisions and normalized seed.
 * Restore it with the original input bindings to rebind references into their object graphs.
 * A checksum detects accidental edits to the data. */
export type GraphContinuation = Readonly<{
	format: 'dataflow-continuation/4';
	fingerprint: string;
	seed: number;
	cursor: number;
	stepsUsed: number;
	completed: readonly CompletedNode[];
	externalCount: number;
	objects: readonly unknown[];
	active?: ActiveNode;
	checksum: string;
}>;

/** Slice result with the failing node or graph address where available. */
export type GraphAdvanceResult<Code extends string = string> = AdvanceResult<
	GraphEvaluation,
	GraphContinuation,
	GraphRunErrorCode | GraphDocErrorCode | Code
> &
	GraphAddress;
