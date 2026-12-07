import { encodeKey } from '../../../lib/core/ref';
import type { Endpoint, GraphDoc, GraphFailure, GraphNode } from '../../../lib/core/dataflow';
import type {
	GraphEditorChange,
	GraphEditorDiagnostic,
	GraphEditorEdge,
	GraphEditorEndpoint,
	GraphEditorNode,
	GraphEditorParameter,
	GraphEditorPort,
	GraphEditorPosition
} from '../../../lib/ui/graph-editor';
import {
	architectureStudyRegistry,
	createArchitectureNode,
	readNodeDescription,
	readNodeLabel,
	readLiveNodes
} from '../../../lib/world/architecture-studies';
import { hasStudyInputs, setEditorParameter } from './study-graph';

// Every editor ID carries the namespace of what it stands for, so no document ID can collide
// with an external input or its binding, and every callback translates back without guessing.
const OP = 'op:';
const INPUT = 'in:';
const EDGE = 'edge:';
const BINDING = 'bind:';

/** Editor ID of a document node. */
export const opNodeId = (id: string) => OP + id;
/** Editor ID of an external input node. */
export const inputNodeId = (id: string) => INPUT + id;
/** Editor ID of a document edge. */
export const edgeId = (id: string) => EDGE + id;
/** Editor ID of the wire that binds an external input to its port. */
export const bindingId = (id: string, { node, port }: Endpoint) =>
	BINDING + encodeKey([id, node, port]);

/** What an editor node or edge ID stands for, or undefined for a foreign ID. */
export function readEditorRef(editorId: string) {
	for (const kind of ['op', 'in', 'edge', 'bind'] as const)
		if (editorId.startsWith(kind + ':')) return { kind, id: editorId.slice(kind.length + 1) };
	return undefined;
}

const sameEndpoint = (a: Endpoint, b: Endpoint) => a.node === b.node && a.port === b.port;

function readTarget({ node, port }: GraphEditorEndpoint): Endpoint | undefined {
	const ref = readEditorRef(node);
	return ref?.kind === 'op' ? { node: ref.id, port } : undefined;
}

type Kinds = ReadonlyMap<string, string>;

/** Wiring of a document as the editor checks it, without parameters or positions. */
function readWiring(doc: GraphDoc, kinds: Kinds) {
	const inputs = [...kinds].map(([id, kind]) => ({ id, kind }));
	return readEditorGraph(doc, inputs, {}, { input: () => [], node: () => [] });
}

/** Why a connect or reconnect edit may not apply, in words, or undefined when it may. */
export function readStudyConnectionIssue(
	doc: GraphDoc,
	change: GraphEditorChange,
	kinds: Kinds
): string | undefined {
	if (change.kind !== 'connect' && change.kind !== 'reconnect') return undefined;
	const { nodes } = readWiring(doc, kinds);
	const source = nodes.find(({ id }) => id === change.from.node);
	const target = nodes.find(({ id }) => id === change.to.node);
	const output = source?.outputs.find(({ name }) => name === change.from.port);
	const input = target?.inputs.find(({ name }) => name === change.to.port);
	const to = readTarget(change.to);
	if (!source || !target || !output || !input || !to) return 'Connect an output to an input.';
	if (source === target) return `${source.label} cannot feed itself.`;
	if (output.kind && input.kind && output.kind !== input.kind)
		return `${input.name} takes ${input.kind}, but ${output.name} gives ${output.kind}.`;
	const from = readTarget(change.from);
	// External inputs have no upstream operation. For an operation, inspect only the
	// wires that will survive the replacement and treat its output as the traversal root.
	if (!from) return undefined;
	const moving = change.kind === 'reconnect' ? change.edgeId : undefined;
	const upstream = readLiveNodes({
		...doc,
		edges: doc.edges.filter((edge) => edgeId(edge.id) !== moving && !sameEndpoint(edge.to, to)),
		outputs: { wire: from }
	});
	if (upstream.has(to.node))
		return `${source.label} already depends on ${target.label}; this wire would close a loop.`;
	return undefined;
}

/** A binding of an external input to a port, with the input's declared kind. */
function readBinding(id: string, to: GraphEditorEndpoint, kinds: Kinds) {
	const kind = kinds.get(id);
	return { id, to, ...(kind && { kind }) };
}

/** The study's input kinds, with the kinds an imported document declares for its own inputs. */
function readDeclaredKinds(doc: GraphDoc, kinds: Kinds): Kinds {
	const declared = (doc.inputs ?? []).flatMap(({ id, kind }) =>
		kind ? [[id, kind] as const] : []
	);
	return new Map([...declared, ...kinds]);
}

/** Adds a wire, replacing the writer of its target port. An external input keeps its other
 * targets, so one input can feed several ports. */
function connect(
	doc: GraphDoc,
	from: GraphEditorEndpoint,
	target: GraphEditorEndpoint,
	kinds: Kinds
): GraphDoc {
	const source = readEditorRef(from.node);
	const to = readTarget(target);
	if (!source || !to || (source.kind !== 'op' && source.kind !== 'in')) return doc;
	const edges = doc.edges.filter((edge) => !sameEndpoint(edge.to, to));
	const inputs = (doc.inputs ?? []).filter((input) => !sameEndpoint(input.to, to));
	if (source.kind === 'in')
		return { ...doc, edges, inputs: [...inputs, readBinding(source.id, to, kinds)] };
	const base = `${source.id}.${from.port}-${to.node}.${to.port}`;
	const taken = new Set(edges.map(({ id }) => id));
	let id = base;
	for (let copy = 2; taken.has(id); copy++) id = `${base}-${copy}`;
	return {
		...doc,
		inputs,
		edges: [...edges, { id, from: { node: source.id, port: from.port }, to }]
	};
}

function disconnect(doc: GraphDoc, editorId: string): GraphDoc {
	const ref = readEditorRef(editorId);
	if (ref?.kind === 'edge') return { ...doc, edges: doc.edges.filter(({ id }) => id !== ref.id) };
	if (ref?.kind !== 'bind') return doc;
	return {
		...doc,
		inputs: (doc.inputs ?? []).filter(({ id, to }) => bindingId(id, to) !== editorId)
	};
}

/** Adds a node of a registered operation under a fresh ID, such as `grow-along-axis-2`. */
function addNode(doc: GraphDoc, op: string, position?: GraphEditorPosition): GraphDoc {
	const taken = new Set(doc.nodes.map(({ id }) => id));
	let id = op;
	for (let copy = 2; taken.has(id); copy++) id = `${op}-${copy}`;
	const node = createArchitectureNode(op, id);
	if (!node) return doc;
	return { ...doc, nodes: [...doc.nodes, position ? { ...node, position } : node] };
}

/** Deletes a node with its wires and bindings, or every binding of an external input. */
function deleteNode(doc: GraphDoc, editorId: string): GraphDoc {
	const ref = readEditorRef(editorId);
	if (ref?.kind === 'in')
		return { ...doc, inputs: (doc.inputs ?? []).filter(({ id }) => id !== ref.id) };
	if (ref?.kind !== 'op') return doc;
	return {
		...doc,
		nodes: doc.nodes.filter(({ id }) => id !== ref.id),
		edges: doc.edges.filter(({ from, to }) => from.node !== ref.id && to.node !== ref.id),
		inputs: (doc.inputs ?? []).filter(({ to }) => to.node !== ref.id)
	};
}

/** Moves or sets a parameter of one document node. Input nodes keep their positions and
 * parameters outside the document, so edits of them leave the document as it is. */
function editNode(
	doc: GraphDoc,
	change: Extract<GraphEditorChange, { kind: 'move' | 'parameter' }>
): GraphDoc {
	const ref = readEditorRef(change.nodeId);
	if (ref?.kind !== 'op') return doc;
	if (change.kind === 'parameter')
		return setEditorParameter(doc, ref.id, change.parameterId, change.value);
	return {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.id === ref.id ? { ...node, position: change.position } : node
		)
	};
}

/** Applies an edit from the editor to the document. A new wire replaces the writer of its
 * target port; a wire that fails the editor's check leaves the document as it is. */
export function applyStudyChange(doc: GraphDoc, change: GraphEditorChange, kinds: Kinds): GraphDoc {
	if (readStudyConnectionIssue(doc, change, kinds)) return doc;
	const declared = readDeclaredKinds(doc, kinds);
	if (change.kind === 'connect') return connect(doc, change.from, change.to, declared);
	// The kind is read before the moved binding goes, so an imported input keeps it.
	if (change.kind === 'reconnect')
		return connect(disconnect(doc, change.edgeId), change.from, change.to, declared);
	if (change.kind === 'disconnect') return disconnect(doc, change.edgeId);
	if (change.kind === 'add') return addNode(doc, change.op, change.position);
	if (change.kind === 'delete') return deleteNode(doc, change.nodeId);
	return change.kind === 'select' ? doc : editNode(doc, change);
}

function readPorts(doc: GraphDoc, node: GraphNode) {
	const op = architectureStudyRegistry.get(node.op);
	const specs = op?.portSpecs;
	if (specs) {
		const showsDocks =
			doc.nodes.some(({ op }) => op === 'core-dock') ||
			doc.edges.some(({ to }) => to.node === node.id && to.port === 'docks');
		const inputs =
			node.op === 'bear' && !showsDocks
				? specs.inputs.filter(({ name }) => name !== 'docks')
				: specs.inputs;
		return { inputs, outputs: specs.outputs };
	}
	if (op)
		return {
			inputs: op.ports.inputs.map((name) => ({ name })),
			outputs: op.ports.outputs.map((name) => ({ name }))
		};
	// An unknown operation shows the ports its wires name, so the wiring stays editable.
	const named = (side: 'from' | 'to') => [
		...new Set(
			doc.edges.filter((edge) => edge[side].node === node.id).map((edge) => edge[side].port)
		)
	];
	return {
		inputs: named('to').map((name): GraphEditorPort => ({ name })),
		outputs: named('from').map((name): GraphEditorPort => ({ name }))
	};
}

/** Reads an own string-keyed entry without falling through to Object.prototype properties. */
export function readOwnRecord<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
	return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Editor nodes and wires of a document, all with namespaced IDs. External inputs appear as
 * input nodes, including declared ones that lost their binding, so they can be wired again. */
export function readEditorGraph(
	doc: GraphDoc,
	inputs: readonly Readonly<{ id: string; kind: string }>[],
	inputPositions: Readonly<Record<string, GraphEditorPosition>>,
	describe: Readonly<{
		input: (id: string) => readonly GraphEditorParameter[];
		node: (node: GraphNode) => readonly GraphEditorParameter[];
	}>
): { nodes: GraphEditorNode[]; edges: GraphEditorEdge[] } {
	const declared = doc.inputs ?? [];
	const inputIds = [...new Set([...inputs.map(({ id }) => id), ...declared.map(({ id }) => id)])];
	const kindOf = new Map(inputs.map(({ id, kind }) => [id, kind]));
	const live = readLiveNodes(doc);
	const liveInputs = new Set(declared.filter(({ to }) => live.has(to.node)).map(({ id }) => id));
	const inputNodes = inputIds.map((id): GraphEditorNode => {
		const kind = kindOf.get(id) ?? declared.find((input) => input.id === id)?.kind;
		return {
			id: inputNodeId(id),
			label: id,
			op: kind ?? 'input',
			role: 'input',
			position: readOwnRecord(inputPositions, id),
			inputs: [],
			outputs: [{ name: 'value', kind }],
			parameters: liveInputs.has(id) ? describe.input(id) : []
		};
	});
	const opNodes = doc.nodes.map((node): GraphEditorNode => ({
		id: opNodeId(node.id),
		label: readNodeLabel(node),
		description: readNodeDescription(node.op)?.description,
		op: node.op,
		position: node.position,
		...readPorts(doc, node),
		parameters: live.has(node.id) && hasStudyInputs(doc, node) ? describe.node(node) : [],
		...(!live.has(node.id) && { idle: true })
	}));
	const bindings = declared.map(({ id, to }) => ({
		id: bindingId(id, to),
		from: { node: inputNodeId(id), port: 'value' },
		to: { node: opNodeId(to.node), port: to.port }
	}));
	const wires = doc.edges.map(({ id, from, to }) => ({
		id: edgeId(id),
		from: { node: opNodeId(from.node), port: from.port },
		to: { node: opNodeId(to.node), port: to.port }
	}));
	return { nodes: [...inputNodes, ...opNodes], edges: [...bindings, ...wires] };
}

/** Addresses a declared graph failure to its node, port or wire in the editor. */
export function readStudyDiagnostic(failure: GraphFailure<string>): GraphEditorDiagnostic {
	const input = failure.inputId;
	return {
		message: failure.message,
		code: failure.code,
		nodeId:
			failure.nodeId !== undefined
				? opNodeId(failure.nodeId)
				: input !== undefined
					? inputNodeId(input)
					: undefined,
		edgeId:
			failure.edgeId !== undefined
				? edgeId(failure.edgeId)
				: input !== undefined && failure.nodeId !== undefined && failure.port !== undefined
					? bindingId(input, { node: failure.nodeId, port: failure.port })
					: undefined,
		port: failure.port
	};
}
