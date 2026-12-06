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
	/** Declared runtime errors from the graph evaluator. */
	GraphRunErrorCode,
	/** Declared graph failure with its diagnostic address when available. */
	GraphFailure,
	/** Node, edge, port, or binding associated with a graph diagnostic. */
	GraphAddress,
	/** Saved state of the operation currently running in a continuation. */
	ActiveNode,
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
	readGraphDoc,
	/** Writes a canonical graph document as JSON. Invalid documents throw TypeError. */
	encodeGraphDoc
} from './document';

export {
	/** Value-based cache revision for a plain graph input. */ readGraphInputRevision
} from './run-fingerprint';

export {
	/** Checks graph wiring and returns node IDs in deterministic topological order. */
	resolveGraph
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

function checkPortNames(names: readonly string[], specs?: readonly { name: string }[]) {
	const unique = new Set(names);
	if (unique.size !== names.length) throw new RangeError('Duplicate operation port');
	if (!specs) return;
	const declared = new Set(specs.map(({ name }) => name));
	if (
		specs.length !== names.length ||
		declared.size !== names.length ||
		names.some((name) => !declared.has(name))
	)
		throw new RangeError('Port specs must match operation port names');
}

/** Registers named operations in insertion order. Duplicate IDs and invalid port declarations throw at registration. */
export function createOpRegistry<const T extends RegisteredOp>(ops: readonly T[]) {
	const entries = new Map<string, T>();
	for (const op of ops) {
		if (entries.has(op.id)) throw new RangeError(`Duplicate operation "${op.id}"`);
		checkPortNames(op.ports.inputs, op.portSpecs?.inputs);
		checkPortNames(op.ports.outputs, op.portSpecs?.outputs);
		entries.set(op.id, op);
	}
	function get<Id extends T['id']>(id: Id): MatchingOp<T, Id> | undefined;
	function get(id: string): T | undefined;
	function get(id: string) {
		return entries.get(id);
	}
	return Object.freeze({ ids: Object.freeze([...entries.keys()]), get });
}
