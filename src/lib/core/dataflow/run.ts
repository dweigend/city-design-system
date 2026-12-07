import { Random } from '../random';
import { clonePlainData } from './detach';
import { canonicalJson, compareText, record } from './document';
import { prepareGraph, type PlannedNode } from './plan';
import { runFingerprint } from './run-fingerprint';
import { sha256 } from './sha256';
import type {
	Endpoint,
	GraphAddress,
	GraphDoc,
	GraphEvaluation,
	GraphFailure,
	GraphInputs,
	GraphOptions,
	GraphRunErrorCode,
	OpRegistry,
	RunKey
} from './types';
import { isPlainData } from './value-graph';

export type Completion = { output: unknown; stepsUsed: number };
export type RunNode = PlannedNode & { runKey: RunKey };
type Prepared = { doc: GraphDoc; nodes: ReadonlyMap<string, PlannedNode>; order: RunNode[] };
export type Run = Prepared & { seed: number; inputs: GraphInputs; fingerprint: string };

export function failure<Code extends GraphRunErrorCode>(
	code: Code,
	message: string,
	address: GraphAddress = {}
): GraphFailure<Code> {
	return { ok: false, code, message, ...address };
}

function readInputs(doc: GraphDoc, inputs: GraphInputs): GraphFailure | undefined {
	const declared = new Set<string>();
	for (const { id, to } of doc.inputs ?? []) {
		declared.add(id);
		const bound: unknown = Object.getOwnPropertyDescriptor(inputs, id)?.value;
		if (
			!record(bound) ||
			!isPlainData(bound) ||
			typeof bound.revision !== 'string' ||
			!Object.hasOwn(bound, 'value')
		)
			return failure('invalid-input', 'Expected a revisioned plain data value', {
				inputId: id,
				nodeId: to.node,
				port: to.port
			});
	}
	return checkInputKeys(inputs, declared);
}

function checkInputKeys(inputs: GraphInputs, declared: ReadonlySet<string>) {
	for (const key of Reflect.ownKeys(inputs)) {
		if (typeof key !== 'string')
			return failure('invalid-input', 'External input bindings require string keys');
		if (!Object.getOwnPropertyDescriptor(inputs, key)?.enumerable)
			return failure('invalid-input', 'External input bindings must be enumerable', {
				inputId: key
			});
		if (!declared.has(key))
			return failure('invalid-input', 'Unknown external input binding', { inputId: key });
	}
}

function readOrder(order: readonly PlannedNode[], inputs: GraphInputs, seed: number): RunNode[] {
	const revisions = new Map<string, string>();
	return order.map((planned) => {
		const { node, op, bindings } = planned;
		const generatorVersion = op.version ?? '1';
		const writers = [...bindings.values()]
			.sort((a, b) => compareText(a.port, b.port))
			.map((binding) => {
				if ('external' in binding)
					return {
						port: binding.port,
						external: binding.external,
						revision: inputs[binding.external].revision
					};
				return {
					port: binding.port,
					from: binding.from,
					revision: revisions.get(binding.from.node)
				};
			});
		const inputRevision = sha256(
			canonicalJson({
				node: node.id,
				op: op.id,
				generatorVersion,
				seed,
				...(Object.hasOwn(node, 'params') && { params: node.params }),
				writers
			})
		);
		revisions.set(node.id, inputRevision);
		return { ...planned, runKey: { nodeId: node.id, inputRevision, generatorVersion, seed } };
	});
}

export function prepareRun(doc: GraphDoc, registry: OpRegistry, options: GraphOptions) {
	const prepared = prepareGraph(doc, registry);
	if (!prepared.ok) return prepared;
	let seed: number;
	try {
		seed = Random.create({ seed: options.seed }).seed;
	} catch {
		return failure('invalid-seed', 'Expected a signed or unsigned 32-bit integer seed');
	}
	const inputs = options.inputs ?? {};
	if (!record(inputs)) return failure('invalid-input', 'Expected named external inputs');
	const invalid = readInputs(prepared.value.doc, inputs);
	if (invalid) return invalid;
	if (!isPlainData(inputs)) return failure('invalid-input', 'Expected plain input bindings');
	const order = readOrder(prepared.value.order, inputs, seed);
	const fingerprint = runFingerprint(
		prepared.value.doc,
		seed,
		order.map(({ runKey }) => runKey.generatorVersion),
		inputs
	);
	const value: Run = {
		...prepared.value,
		seed,
		inputs: clonePlainData(inputs),
		fingerprint,
		order
	};
	return { ok: true, value } as const;
}

export class PortReadError extends Error {
	constructor(
		readonly nodeId: string,
		readonly port: string,
		cause: unknown
	) {
		super(cause instanceof Error ? cause.message : String(cause), { cause });
	}
}

function portValue(
	run: Run,
	completed: ReadonlyMap<string, Pick<Completion, 'output'>>,
	{ node, port }: Endpoint
): unknown {
	const output = completed.get(node)?.output;
	if (run.nodes.get(node)?.ports.outputs.length === 1) return output;
	try {
		return Object.hasOwn(output as object, port)
			? (output as Record<string, unknown>)[port]
			: undefined;
	} catch (error) {
		throw new PortReadError(node, port, error);
	}
}

export function nodeInput(
	run: Run,
	completed: ReadonlyMap<string, Completion>,
	{ bindings, ports }: PlannedNode
) {
	const entries = ports.inputs.flatMap(({ name }) => {
		const binding = bindings.get(name);
		if (!binding) return [];
		const value =
			'external' in binding
				? run.inputs[binding.external].value
				: portValue(run, completed, binding.from);
		return [[name, value] as const];
	});
	return ports.inputs.length <= 1 ? entries[0]?.[1] : Object.fromEntries(entries);
}

export function checkOutput({ ports }: PlannedNode, value: unknown) {
	if (ports.outputs.length <= 1) return;
	if (
		typeof value !== 'object' ||
		value === null ||
		ports.outputs.some(({ name, optional }) => !optional && !Object.hasOwn(value, name))
	)
		throw new TypeError('Expected an object with the declared output ports');
}

export function readEvaluation(
	run: Run,
	completed: ReadonlyMap<string, Completion>
): GraphEvaluation {
	return {
		outputs: Object.fromEntries(
			Object.entries(run.doc.outputs).map(([name, endpoint]) => [
				name,
				portValue(run, completed, endpoint)
			])
		),
		nodes: Object.fromEntries([...completed].map(([id, { output }]) => [id, output])),
		order: run.order.map(({ node }) => node.id)
	};
}
