import { ordered, orderedInputs, readGraphDoc } from './document';
import { createReadyHeap } from './ready-heap';
import type {
	Endpoint,
	GraphAddress,
	GraphDoc,
	GraphDocErrorCode,
	GraphFailure,
	GraphNode,
	OpRegistry,
	RuntimeOp
} from './types';

type Port = Readonly<{ name: string; kind?: string; optional?: boolean }>;
export type Binding =
	Readonly<{ port: string; external: string }> | Readonly<{ port: string; from: Endpoint }>;

export type PlannedNode = {
	node: GraphNode;
	op: RuntimeOp;
	ports: Readonly<{ inputs: readonly Port[]; outputs: readonly Port[] }>;
	bindings: Map<string, Binding>;
	dependents: PlannedNode[];
	degree: number;
};

function error(
	code: GraphDocErrorCode,
	message: string,
	address: GraphAddress = {}
): GraphFailure<GraphDocErrorCode> {
	return { ok: false, code, message, ...address };
}

function readPorts(op: RuntimeOp) {
	const describe = (names: readonly string[], specs: readonly Port[] | undefined) =>
		names.map((name) => specs?.find((spec) => spec.name === name) ?? { name });
	return {
		inputs: describe(op.ports.inputs, op.portSpecs?.inputs),
		outputs: describe(op.ports.outputs, op.portSpecs?.outputs)
	};
}

function bind(
	target: PlannedNode,
	binding: Binding,
	kind: string | undefined,
	address: GraphAddress
) {
	const { port } = binding;
	const spec = target.ports.inputs.find(({ name }) => name === port);
	const location = { ...address, nodeId: target.node.id, port };
	if (!spec) return error('unknown-port', 'Unknown input port', location);
	if (spec.kind !== undefined && kind !== undefined && spec.kind !== kind)
		return error('port-type-mismatch', `Cannot connect "${kind}" to "${spec.kind}"`, location);
	if (target.bindings.has(port))
		return error('duplicate-input-binding', 'Input port has more than one writer', location);
	target.bindings.set(port, binding);
}

function bindEdges(doc: GraphDoc, nodes: ReadonlyMap<string, PlannedNode>) {
	const ids = new Set<string>();
	for (const { id, from, to } of ordered(doc.edges)) {
		const address = { edgeId: id };
		if (ids.has(id)) return error('duplicate-edge', 'Duplicate edge ID', address);
		ids.add(id);
		const source = nodes.get(from.node);
		const target = nodes.get(to.node);
		if (!source)
			return error('dangling-endpoint', 'Unknown source node', {
				...address,
				nodeId: from.node,
				port: from.port
			});
		if (!target)
			return error('dangling-endpoint', 'Unknown target node', {
				...address,
				nodeId: to.node,
				port: to.port
			});
		if (source === target)
			return error('self-loop', 'An edge cannot connect a node to itself', {
				...address,
				nodeId: to.node,
				port: to.port
			});
		const port = source.ports.outputs.find(({ name }) => name === from.port);
		if (!port)
			return error('unknown-port', 'Unknown output port', {
				...address,
				nodeId: from.node,
				port: from.port
			});
		const failure = bind(target, { port: to.port, from }, port.kind, address);
		if (failure) return failure;
		source.dependents.push(target);
		target.degree++;
	}
}

function bindInputs(doc: GraphDoc, nodes: ReadonlyMap<string, PlannedNode>) {
	// One input ID may feed several ports, but each port once and always with one kind.
	const kinds = new Map<string, string | undefined>();
	const targets = new Set<string>();
	for (const { id, to, kind } of orderedInputs(doc.inputs ?? [])) {
		const address = { inputId: id, nodeId: to.node, port: to.port };
		const key = JSON.stringify([id, to.node, to.port]);
		if (targets.has(key) || (kinds.has(id) && kinds.get(id) !== kind))
			return error('duplicate-input', 'Duplicate graph input ID', address);
		targets.add(key);
		kinds.set(id, kind);
		const target = nodes.get(to.node);
		if (!target) return error('dangling-endpoint', 'Unknown input target node', address);
		const failure = bind(target, { port: to.port, external: id }, kind, address);
		if (failure) return failure;
	}
}

function checkOutputs(doc: GraphDoc, nodes: ReadonlyMap<string, PlannedNode>) {
	for (const [output, { node, port }] of Object.entries(doc.outputs)) {
		const address = { outputName: output, nodeId: node, port };
		const source = nodes.get(node);
		if (!source) return error('dangling-endpoint', 'Unknown graph output node', address);
		if (!source.ports.outputs.some(({ name }) => name === port))
			return error('unknown-port', 'Unknown graph output port', address);
	}
}

function topologicalOrder(nodes: ReadonlyMap<string, PlannedNode>): PlannedNode[] {
	const ready = createReadyHeap<PlannedNode>();
	for (const node of nodes.values()) if (node.degree === 0) ready.push(node);
	const order = [];
	for (let next = ready.pop(); next; next = ready.pop()) {
		order.push(next);
		for (const target of next.dependents) {
			target.degree--;
			if (target.degree === 0) ready.push(target);
		}
	}
	return order;
}

function cycleNode(nodes: ReadonlyMap<string, PlannedNode>): string {
	const seen = new Set<string>();
	let blocked = [...nodes.values()].find(({ degree }) => degree > 0) as PlannedNode;
	while (!seen.has(blocked.node.id)) {
		seen.add(blocked.node.id);
		// In the subgraph left by Kahn, every blocked node has a blocked predecessor.
		for (const binding of blocked.bindings.values()) {
			if (!('from' in binding)) continue;
			const source = nodes.get(binding.from.node);
			if (source && source.degree > 0) {
				blocked = source;
				break;
			}
		}
	}
	return blocked.node.id;
}

function missingInput(order: readonly PlannedNode[]) {
	for (const { node, ports, bindings } of order)
		for (const { name, optional } of ports.inputs)
			if (!optional && !bindings.has(name))
				return error('missing-input', 'Required port has no writer', {
					nodeId: node.id,
					port: name
				});
}

export function prepareGraph(raw: GraphDoc, registry: OpRegistry) {
	const parsed = readGraphDoc(raw);
	if (!parsed.ok) return parsed;
	const doc = parsed.value;
	const nodes = new Map<string, PlannedNode>();
	for (const node of ordered(doc.nodes)) {
		const address = { nodeId: node.id };
		if (nodes.has(node.id)) return error('duplicate-node', 'Duplicate node ID', address);
		const op = registry.get(node.op) as RuntimeOp | undefined;
		if (!op) return error('unknown-op', `Unknown operation "${node.op}"`, address);
		nodes.set(node.id, {
			node,
			op,
			ports: readPorts(op),
			bindings: new Map(),
			dependents: [],
			degree: /* Exact arithmetic: the node has no incoming edges yet. */ 0
		});
	}

	const failure = bindEdges(doc, nodes) ?? bindInputs(doc, nodes) ?? checkOutputs(doc, nodes);
	if (failure) return failure;
	const order = topologicalOrder(nodes);
	if (order.length !== nodes.size)
		return error('cycle', 'Graph has a cycle', { nodeId: cycleNode(nodes) });
	const missing = missingInput(order);
	if (missing) return missing;
	return { ok: true, value: { doc, order, nodes } } as const;
}

export function resolveGraph(doc: GraphDoc, registry: OpRegistry) {
	const result = prepareGraph(doc, registry);
	if (!result.ok) return result;
	return { ok: true, value: result.value.order.map(({ node }) => node.id) } as const;
}
