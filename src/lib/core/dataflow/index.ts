/** Module: Registers pure operations and evaluates deterministic, versioned dataflow graphs. */

import type { RegisteredOp } from './types';

export type {
	/** Declared success or failure of an operation. */
	Result,
	/** Address of a node port. */
	Endpoint,
	/** Unadorned names of operation ports. */
	Ports,
	/** Name, kind and optionality of a typed port. */
	PortSpec,
	/** Reproduction identity of a node run. */
	RunKey,
	/** Versioned run identity and live keyed random streams. */
	NodeExecutionContext,
	/** Cumulative limit and maximum slice size in steps. */
	StepBudget,
	/** A bounded operation slice and its termination state. */
	AdvanceResult,
	/** Function that starts or continues a bounded operation. */
	Advance,
	/** Pure operation and optional graph hooks. */
	Op,
	/** Serializable invocation of an operation. */
	GraphNode,
	/** Serializable edge between two ports. */
	GraphEdge,
	/** Named binding for a runtime input. */
	GraphInputSpec,
	/** Versioned graph wiring and parameters. */
	GraphDoc,
	/** Declared errors in graph documents and wiring. */
	GraphDocErrorCode,
	/** Revisioned values bound by graph input ID. */
	GraphInputs,
	/** Runtime inputs and seed. */
	GraphOptions,
	/** Raw node values, named graph outputs and execution order. */
	GraphEvaluation,
	/** JSON checkpoint for a suspended graph run. */
	GraphContinuation,
	/** Termination state of a graph slice, with error addresses. */
	GraphAdvanceResult
} from './types';

export {
	/** Reads and validates the JSON shape and format version of a graph document. */
	parseGraphDoc,
	/** Writes a canonical graph document as JSON. Invalid documents throw TypeError. */
	serializeGraphDoc
} from './document';

export {
	/** Checks graph wiring and returns node IDs in deterministic topological order. */
	validateGraph
} from './plan';

export {
	/** Creates an evaluator whose cache lasts for the instance. Atomic nodes cost one step.
	 * Zero inputs pass undefined, one passes its value directly, and multiple inputs form a
	 * record by port name. Single outputs are direct values, while multiple outputs read
	 * own properties by port name. Omitted optional inputs are absent from the record.
	 * A slice reports the steps used in that call. A resumed run may raise its cumulative limit. */
	createGraphEvaluator
} from './evaluate';

type MatchingOp<T, Id extends string> = T extends { id: infer Key }
	? Id extends Key
		? T
		: never
	: never;

/** Registers named operations in insertion order. Duplicate IDs throw at registration. */
export function createOpRegistry<const T extends RegisteredOp>(ops: readonly T[]) {
	const entries = new Map<string, T>();
	for (const op of ops) {
		if (entries.has(op.id)) throw new RangeError(`Duplicate operation "${op.id}"`);
		entries.set(op.id, op);
	}
	function get<Id extends T['id']>(id: Id): MatchingOp<T, Id> | undefined;
	function get(id: string): T | undefined;
	function get(id: string) {
		return entries.get(id);
	}
	return Object.freeze({ ids: Object.freeze([...entries.keys()]), get });
}
