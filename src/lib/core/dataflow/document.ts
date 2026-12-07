import type { Endpoint, GraphDoc, GraphDocErrorCode, GraphFailure, GraphInputSpec } from './types';

export function compareText(a: string, b: string): number {
	return a < b ? -1 : Number(a !== b);
}

export function record(value: unknown): value is Record<string, unknown> {
	if (value === null || typeof value !== 'object') return false;
	const prototype: unknown = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

export function list(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}

function atom(value: unknown): value is string | number | boolean | null {
	return (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		(typeof value === 'number' && Number.isFinite(value))
	);
}

export function dataEntries(value: Record<string, unknown>) {
	return Reflect.ownKeys(value).map((key): [string, unknown] => {
		const descriptor = Object.getOwnPropertyDescriptor(value, key);
		if (typeof key !== 'string' || !descriptor?.enumerable || !('value' in descriptor))
			throw new TypeError('Expected enumerable string-keyed data');
		return [key, descriptor.value];
	});
}

export function denseValues(value: readonly unknown[]): unknown[] {
	if (Reflect.ownKeys(value).length !== value.length + 1)
		throw new TypeError('Expected a dense list of values');
	return Array.from({ length: value.length }, (_, index) => {
		const descriptor = Object.getOwnPropertyDescriptor(value, index);
		if (!descriptor?.enumerable || !('value' in descriptor))
			throw new TypeError('Expected a dense list of values');
		return descriptor.value as unknown;
	});
}

type JsonTask = { value: unknown } | { text: string; source?: object };

function pushFields(
	pending: JsonTask[],
	fields: readonly (readonly [string | undefined, unknown])[]
) {
	for (let i = fields.length - 1; i >= 0; i--) {
		const [key, value] = fields[i];
		pending.push({ value });
		if (key !== undefined) pending.push({ text: JSON.stringify(key) + ':' });
		if (i > 0) pending.push({ text: ',' });
	}
}

function pushContainer(value: object, pending: JsonTask[], text: string[]) {
	if (list(value)) {
		text.push('[');
		pending.push({ text: ']', source: value });
		pushFields(
			pending,
			denseValues(value).map((child) => [undefined, child] as const)
		);
		return;
	}
	if (!record(value)) throw new TypeError('Expected a plain JSON object');
	text.push('{');
	pending.push({ text: '}', source: value });
	pushFields(
		pending,
		dataEntries(value).sort(([a], [b]) => compareText(a, b))
	);
}

export function canonicalJson(value: unknown): string {
	const ancestors = new Set<object>();
	const pending: JsonTask[] = [{ value }];
	const text: string[] = [];
	while (pending.length) {
		const task = pending.pop() as JsonTask;
		if ('text' in task) {
			text.push(task.text);
			if (task.source) ancestors.delete(task.source);
			continue;
		}
		const entry = task.value;
		if (atom(entry)) {
			text.push(JSON.stringify(entry));
			continue;
		}
		if (typeof entry !== 'object' || entry === null || ancestors.has(entry))
			throw new TypeError('Expected acyclic JSON data');
		ancestors.add(entry);
		pushContainer(entry, pending, text);
	}
	return text.join('');
}

function id(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0;
}

function endpoint(value: unknown): value is Endpoint {
	return record(value) && id(value.node) && id(value.port);
}

function position(value: unknown): boolean {
	return record(value) && Number.isFinite(value.x) && Number.isFinite(value.y);
}

function invalidDocument(message: string): GraphFailure<'invalid-document'> {
	return { ok: false, code: 'invalid-document', message };
}

function readNodes(nodes: unknown[]): GraphFailure<GraphDocErrorCode> | undefined {
	for (const node of nodes) {
		if (!record(node) || !id(node.id) || !id(node.op))
			return invalidDocument('Expected nodes with operation IDs');
		if (Object.hasOwn(node, 'position') && !position(node.position))
			return { ...invalidDocument('Expected a finite node position'), nodeId: node.id };
		if (Object.hasOwn(node, 'params')) {
			try {
				canonicalJson(node.params);
			} catch {
				return {
					ok: false,
					code: 'invalid-parameters',
					message: 'Expected acyclic JSON parameters',
					nodeId: node.id
				};
			}
		}
	}
}

function readEdges(edges: unknown) {
	if (!list(edges)) return invalidDocument('Expected an edge list');
	for (const edge of edges) {
		if (!record(edge) || !id(edge.id)) return invalidDocument('Expected edges with IDs');
		if (!endpoint(edge.from) || !endpoint(edge.to))
			return { ...invalidDocument('Expected edge endpoints'), edgeId: edge.id };
	}
}

function readOutputs(outputs: unknown) {
	if (!record(outputs)) return invalidDocument('Expected named graph outputs');
	for (const [output, value] of Object.entries(outputs))
		if (!id(output) || !endpoint(value))
			return { ...invalidDocument('Expected a named output endpoint'), outputName: output };
}

function readBindings(raw: Record<string, unknown>) {
	if (!Object.hasOwn(raw, 'inputs')) return;
	if (!list(raw.inputs)) return invalidDocument('Expected an input binding list');
	for (const input of raw.inputs) {
		if (!record(input) || !id(input.id)) return invalidDocument('Expected input bindings with IDs');
		if (!endpoint(input.to) || (Object.hasOwn(input, 'kind') && !id(input.kind)))
			return {
				...invalidDocument('Expected an input endpoint and optional kind'),
				inputId: input.id
			};
	}
}

const graphFields = new Set<PropertyKey>(['format', 'nodes', 'edges', 'inputs', 'outputs']);

function unknownField(raw: Record<string, unknown>) {
	return Reflect.ownKeys(raw).some((key) => !graphFields.has(key));
}

export function readGraphDoc(
	raw: unknown
): Readonly<{ ok: true; value: GraphDoc }> | GraphFailure<GraphDocErrorCode> {
	try {
		if (!record(raw)) return invalidDocument('Expected a graph document object');
		const invalid = unknownField(raw) ? invalidDocument('Unknown graph document field') : undefined;
		return invalid ?? readDocument(raw);
	} catch {
		return invalidDocument('Expected acyclic JSON graph data');
	}
}

function readDocument(raw: Record<string, unknown>): ReturnType<typeof readGraphDoc> {
	if (!id(raw.format)) return invalidDocument('Expected a graph format string');
	if (raw.format !== 'dataflow/1')
		return { ok: false, code: 'unsupported-version', message: 'Expected dataflow/1 format' };
	if (!Array.isArray(raw.nodes)) return invalidDocument('Expected a node list');
	const error =
		readNodes(raw.nodes) ?? readEdges(raw.edges) ?? readOutputs(raw.outputs) ?? readBindings(raw);
	if (error) return error;
	return { ok: true, value: JSON.parse(canonicalJson(raw)) as GraphDoc };
}

export function ordered<T extends { id: string }>(entries: readonly T[]): T[] {
	return [...entries].sort((a, b) => compareText(a.id, b.id));
}

/** Input declarations by ID, then by target, so a fanned-out input encodes canonically. */
export function orderedInputs(inputs: readonly GraphInputSpec[]): GraphInputSpec[] {
	return [...inputs].sort(
		(a, b) =>
			compareText(a.id, b.id) ||
			compareText(a.to.node, b.to.node) ||
			compareText(a.to.port, b.to.port)
	);
}

export function encodeGraphDoc(doc: GraphDoc): string {
	const parsed = readGraphDoc(doc);
	if (!parsed.ok) throw new TypeError(parsed.message);
	return encodeValidatedDoc(parsed.value);
}

export function encodeValidatedDoc({ nodes, edges, inputs, ...rest }: GraphDoc): string {
	return canonicalJson({
		...rest,
		nodes: ordered(nodes),
		edges: ordered(edges),
		...(inputs && { inputs: orderedInputs(inputs) })
	});
}
