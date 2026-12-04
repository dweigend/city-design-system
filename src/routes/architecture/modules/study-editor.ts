import type { Endpoint, GraphDoc, GraphFailure, GraphNode } from '../../../lib/core/dataflow';
import type {
	GraphEditorChange,
	GraphEditorDiagnostic,
	GraphEditorEdge,
	GraphEditorNode,
	GraphEditorParameter,
	GraphEditorPort,
	GraphEditorPosition
} from '../../../lib/ui/graph-editor';
import { architecturePipelineRegistry } from '../../../lib/world/architecture-graph';

/** Prefix of editor nodes and edges that stand for the document's external inputs. */
export const INPUT_PREFIX = 'input:';

const sameEndpoint = (a: Endpoint, b: Endpoint) => a.node === b.node && a.port === b.port;

function connect(doc: GraphDoc, from: Endpoint, to: Endpoint, kinds: ReadonlyMap<string, string>) {
	const edges = doc.edges.filter((edge) => !sameEndpoint(edge.to, to));
	const inputs = (doc.inputs ?? []).filter((input) => !sameEndpoint(input.to, to));
	if (from.node.startsWith(INPUT_PREFIX)) {
		const id = from.node.slice(INPUT_PREFIX.length);
		const kind = kinds.get(id);
		const bound = { id, to, ...(kind && { kind }) };
		return { ...doc, edges, inputs: [...inputs.filter((input) => input.id !== id), bound] };
	}
	const base = `${from.node}.${from.port}-${to.node}.${to.port}`;
	const taken = new Set(edges.map(({ id }) => id));
	let id = base;
	for (let copy = 2; taken.has(id); copy++) id = `${base}-${copy}`;
	return { ...doc, inputs, edges: [...edges, { id, from, to }] };
}

function disconnect(doc: GraphDoc, edgeId: string): GraphDoc {
	if (!edgeId.startsWith(INPUT_PREFIX))
		return { ...doc, edges: doc.edges.filter(({ id }) => id !== edgeId) };
	const id = edgeId.slice(INPUT_PREFIX.length);
	return { ...doc, inputs: (doc.inputs ?? []).filter((input) => input.id !== id) };
}

/** Applies a move, connect or disconnect from the editor. A new wire replaces the writer of its
 * target port. Input nodes keep their positions outside the document, so a move of one is ignored. */
export function applyStudyChange(
	doc: GraphDoc,
	change: GraphEditorChange,
	kinds: ReadonlyMap<string, string>
): GraphDoc {
	switch (change.kind) {
		case 'move':
			return {
				...doc,
				nodes: doc.nodes.map((node) =>
					node.id === change.nodeId ? { ...node, position: change.position } : node
				)
			};
		case 'connect':
			return connect(doc, change.from, change.to, kinds);
		case 'disconnect':
			return disconnect(doc, change.edgeId);
		default:
			return doc;
	}
}

function readPorts(doc: GraphDoc, node: GraphNode) {
	const op = architecturePipelineRegistry.get(node.op);
	const specs = op?.portSpecs;
	if (specs) return { inputs: specs.inputs, outputs: specs.outputs };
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

/** Editor nodes and wires of a document. External inputs appear as input nodes, including
 * declared ones that lost their binding, so a disconnected input can be wired again. */
export function readEditorGraph(
	doc: GraphDoc,
	inputs: readonly Readonly<{ id: string; kind: string }>[],
	inputPositions: Readonly<Record<string, GraphEditorPosition>>,
	describe: (
		node: Readonly<{ id: string; op: string; params?: unknown }>
	) => readonly GraphEditorParameter[]
): { nodes: GraphEditorNode[]; edges: GraphEditorEdge[] } {
	const declared = doc.inputs ?? [];
	const inputIds = [...new Set([...inputs.map(({ id }) => id), ...declared.map(({ id }) => id)])];
	const kindOf = new Map(inputs.map(({ id, kind }) => [id, kind]));
	const inputNodes = inputIds.map((id): GraphEditorNode => {
		const kind = kindOf.get(id) ?? declared.find((input) => input.id === id)?.kind;
		const nodeId = INPUT_PREFIX + id;
		return {
			id: nodeId,
			label: id,
			op: kind ?? 'input',
			role: 'input',
			position: inputPositions[id],
			inputs: [],
			outputs: [{ name: 'value', kind }],
			parameters: describe({ id: nodeId, op: 'input' })
		};
	});
	const opNodes = doc.nodes.map((node): GraphEditorNode => ({
		id: node.id,
		label: node.id,
		op: node.op,
		position: node.position,
		...readPorts(doc, node),
		parameters: describe(node)
	}));
	const inputEdges = declared.map(({ id, to }) => ({
		id: INPUT_PREFIX + id,
		from: { node: INPUT_PREFIX + id, port: 'value' },
		to
	}));
	return { nodes: [...inputNodes, ...opNodes], edges: [...inputEdges, ...doc.edges] };
}

/** Addresses a declared graph failure to its node, port or wire in the editor. */
export function readStudyDiagnostic(failure: GraphFailure<string>): GraphEditorDiagnostic {
	const input = failure.inputId === undefined ? undefined : INPUT_PREFIX + failure.inputId;
	return {
		message: failure.message,
		code: failure.code,
		nodeId: failure.nodeId ?? input,
		edgeId: failure.edgeId ?? input,
		port: failure.port
	};
}
