import { Random } from '../random';
import { detachOutputs, isMutableContainer, ownClosureBearing } from './detach';
import { canonicalJson, compareText, record, encodeGraphDoc } from './document';
import { prepareGraph, type PlannedNode } from './plan';
import { sha256 } from './sha256';
import type {
	Endpoint,
	GraphAddress,
	GraphDoc,
	GraphEvaluation,
	GraphFailure,
	GraphInputs,
	GraphOptions,
	OpRegistry,
	RunKey
} from './types';
import { reachableObjects } from './value-graph';

export type Completion = { output: unknown; stepsUsed: number };
export type RunNode = PlannedNode & { runKey: RunKey };
type Prepared = { doc: GraphDoc; nodes: ReadonlyMap<string, PlannedNode>; order: RunNode[] };
export type InputSnapshotCache = {
	fingerprint: string;
	rawValues: readonly unknown[];
	inputs: GraphInputs;
};
export type Run = Prepared & {
	seed: number;
	inputs: GraphInputs;
	externalObjects: WeakSet<object>;
	fingerprint: string;
};

export function failure(code: string, message: string, address: GraphAddress = {}): GraphFailure {
	return { ok: false, code, message, ...address };
}

function readInputs(doc: GraphDoc, inputs: GraphInputs): GraphFailure | undefined {
	const declared = new Set<string>();
	for (const { id, to } of doc.inputs ?? []) {
		declared.add(id);
		const bound = Object.hasOwn(inputs, id) ? inputs[id] : undefined;
		if (!record(bound) || typeof bound.revision !== 'string' || !Object.hasOwn(bound, 'value'))
			return failure('invalid-input', 'Expected a revisioned external value', {
				inputId: id,
				nodeId: to.node,
				port: to.port
			});
	}
	for (const inputId of Object.keys(inputs))
		if (!declared.has(inputId))
			return failure('invalid-input', 'Unknown external input binding', { inputId });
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

function sameRawValues(a: readonly unknown[], b: readonly unknown[]) {
	return a.length === b.length && a.every((entry, index) => Object.is(entry, b[index]));
}

function isolateExternalInputs(
	inputs: GraphInputs,
	fingerprint: string,
	snapshotCache?: { current?: InputSnapshotCache }
) {
	const rawEntries = Object.entries(inputs).sort(([a], [b]) => compareText(a, b));
	const rawValues = rawEntries.map(([, { value }]) => value);
	const allExternal = reachableObjects(rawValues);
	const externalObjects = new WeakSet<object>(allExternal);
	const reusablePure =
		!allExternal.some(ownClosureBearing) && !allExternal.some(isMutableContainer);
	const cached = snapshotCache?.current;
	if (
		reusablePure &&
		cached?.fingerprint === fingerprint &&
		sameRawValues(cached.rawValues, rawValues)
	)
		return { isolatedInputs: cached.inputs, externalObjects };
	const detachedValues = detachOutputs(rawValues, externalObjects);
	const isolatedInputs: GraphInputs = Object.fromEntries(
		rawEntries.map(([id, entry], index) => [
			id,
			{ revision: entry.revision, value: detachedValues[index] }
		])
	);
	if (snapshotCache)
		snapshotCache.current = reusablePure
			? { fingerprint, rawValues, inputs: isolatedInputs }
			: undefined;
	return { isolatedInputs, externalObjects };
}

export function prepareRun(
	doc: GraphDoc,
	registry: OpRegistry,
	options: GraphOptions,
	snapshotCache?: { current?: InputSnapshotCache }
) {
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
	const order = readOrder(prepared.value.order, inputs, seed);
	const fingerprint = canonicalJson([
		encodeGraphDoc(prepared.value.doc),
		seed,
		order.map(({ runKey }) => runKey.generatorVersion),
		Object.entries(inputs)
			.sort(([a], [b]) => compareText(a, b))
			.map(([id, value]) => [id, value.revision])
	]);
	const { isolatedInputs, externalObjects } = isolateExternalInputs(
		inputs,
		fingerprint,
		snapshotCache
	);
	const value: Run = {
		...prepared.value,
		seed,
		inputs: isolatedInputs,
		externalObjects,
		fingerprint,
		order
	};
	return { ok: true, value } as const;
}

function portValue(
	run: Run,
	completed: ReadonlyMap<string, Pick<Completion, 'output'>>,
	{ node, port }: Endpoint
): unknown {
	const output = completed.get(node)?.output;
	if (run.nodes.get(node)?.ports.outputs.length === 1) return output;
	return Object.hasOwn(output as object, port)
		? (output as Record<string, unknown>)[port]
		: undefined;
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
	const ids = [...completed.keys()];
	const detached = detachOutputs(
		[...completed.values()].map(({ output }) => output),
		run.externalObjects
	);
	const values = new Map(ids.map((id, index) => [id, { output: detached[index] }]));
	return {
		outputs: Object.fromEntries(
			Object.entries(run.doc.outputs).map(([name, endpoint]) => [
				name,
				portValue(run, values, endpoint)
			])
		),
		nodes: Object.fromEntries(ids.map((id, index) => [id, detached[index]])),
		order: run.order.map(({ node }) => node.id)
	};
}
