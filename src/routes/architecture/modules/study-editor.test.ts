import { expect, test } from 'bun:test';
import { readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice } from '../../../config/module-study';
import {
	applyStudyChange,
	bindingId,
	edgeId,
	inputNodeId,
	opNodeId,
	readEditorGraph,
	readOwnRecord,
	readStudyDiagnostic
} from './study-editor';
import {
	createStudyDoc,
	readNodeParameters,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';

const parameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: 4,
	steps: 0,
	suggestions: true,
	system: 'stack'
};
const kinds = new Map([
	['plan', 'plan'],
	['occupancy', 'occupancy'],
	['placed', 'connection-specs']
]);
const inputs = [...kinds].map(([id, kind]) => ({ id, kind }));
const choices = {
	lattice: [{ value: defaultLattice, label: 'Default' }],
	system: [
		{ value: 'frame', label: 'Frame' },
		{ value: 'stack', label: 'Stack' }
	]
};
const placedTarget = { node: 'connect', port: 'placed' };
const describe = {
	input: () => [],
	node: (node: GraphDoc['nodes'][number]) => readNodeParameters(node, choices)
};

/** A second bear node ahead of the primary one, fed by the same wires and feeding no output. */
function withSecondBear(doc: GraphDoc): GraphDoc {
	const copy = { id: 'bear-2', op: 'bear', params: { system: 'frame' } };
	const fed = doc.edges.filter(({ to }) => to.node === 'bear');
	const wires = fed.map((edge) => ({
		...edge,
		id: `${edge.id}-2`,
		to: { ...edge.to, node: 'bear-2' }
	}));
	return { ...doc, nodes: [copy, ...doc.nodes], edges: [...doc.edges, ...wires] };
}

function systemOf(doc: GraphDoc, id: string) {
	const graph = readEditorGraph(doc, inputs, {}, describe);
	return graph.nodes.find((node) => node.id === opNodeId(id))?.parameters?.[0]?.value;
}

test('two nodes of one operation read and write their own parameters', () => {
	const doc = withSecondBear(createStudyDoc(parameters));
	expect(systemOf(doc, 'bear')).toBe('stack');
	expect(systemOf(doc, 'bear-2')).toBe('frame');
	// The sidebar shows the node that feeds the layout output, not the first bear node.
	expect(
		readStudyParameters(doc, parameters, {
			lattices: [defaultLattice],
			systems: ['frame', 'stack']
		}).system
	).toBe('stack');
	const edited = applyStudyChange(
		doc,
		{ kind: 'parameter', nodeId: opNodeId('bear-2'), parameterId: 'system', value: 'stack' },
		kinds
	);
	expect(systemOf(edited, 'bear-2')).toBe('stack');
	expect(edited.nodes.find(({ id }) => id === 'bear')).toBe(
		doc.nodes.find(({ id }) => id === 'bear')
	);
	const sidebar = setStudyParameter(doc, 'system', 'frame');
	expect(systemOf(sidebar, 'bear')).toBe('frame');
	expect(sidebar.nodes.find(({ id }) => id === 'bear-2')).toBe(doc.nodes[0]);
});

function rename(
	doc: GraphDoc,
	node: string,
	nodeTo: string,
	edge: string,
	edgeTo: string
): GraphDoc {
	const at = <T extends { node: string }>(end: T) =>
		end.node === node ? { ...end, node: nodeTo } : end;
	return {
		...doc,
		nodes: doc.nodes.map((entry) => (entry.id === node ? { ...entry, id: nodeTo } : entry)),
		edges: doc.edges.map((entry) => ({
			id: entry.id === edge ? edgeTo : entry.id,
			from: at(entry.from),
			to: at(entry.to)
		})),
		inputs: (doc.inputs ?? []).map((entry) => ({ ...entry, to: at(entry.to) })),
		outputs: Object.fromEntries(Object.entries(doc.outputs).map(([name, end]) => [name, at(end)]))
	};
}

for (const [node, edge] of [
	['input:plan', 'input:placed'],
	['in:plan', 'bind:placed']
])
	test(`document IDs that look like input IDs stay distinct (${node}, ${edge})`, () => {
		const doc = rename(createStudyDoc(parameters), 'bear', node, 'member-graph', edge);
		const graph = readEditorGraph(doc, inputs, {}, describe);
		const nodeIds = graph.nodes.map(({ id }) => id);
		const edgeIds = graph.edges.map(({ id }) => id);
		expect(new Set(nodeIds).size).toBe(nodeIds.length);
		expect(new Set(edgeIds).size).toBe(edgeIds.length);
		expect(nodeIds).toContain(opNodeId(node));
		expect(nodeIds).toContain(inputNodeId('plan'));
		expect(edgeIds).toContain(edgeId(edge));
		expect(edgeIds).toContain(bindingId('placed', placedTarget));

		const cut = applyStudyChange(doc, { kind: 'disconnect', edgeId: edgeId(edge) }, kinds);
		expect(cut.edges.map(({ id }) => id)).toEqual(
			doc.edges.filter(({ id }) => id !== edge).map(({ id }) => id)
		);
		expect(cut.inputs).toEqual(doc.inputs);
		const unbound = applyStudyChange(
			doc,
			{ kind: 'disconnect', edgeId: bindingId('placed', placedTarget) },
			kinds
		);
		expect(unbound.edges).toEqual(doc.edges);
		expect(unbound.inputs?.map(({ id }) => id)).toEqual(['plan', 'occupancy', 'edits']);

		const moved = applyStudyChange(
			doc,
			{ kind: 'move', nodeId: opNodeId(node), position: { x: 1, y: 2 } },
			kinds
		);
		expect(moved.nodes.find(({ id }) => id === node)?.position).toEqual({ x: 1, y: 2 });
		expect(
			applyStudyChange(
				doc,
				{ kind: 'move', nodeId: inputNodeId('plan'), position: { x: 1, y: 2 } },
				kinds
			)
		).toBe(doc);

		expect(
			readStudyDiagnostic({ ok: false, code: 'x', message: 'm', nodeId: node, edgeId: edge })
		).toMatchObject({
			nodeId: opNodeId(node),
			edgeId: edgeId(edge)
		});
		expect(
			readStudyDiagnostic({
				ok: false,
				code: 'x',
				message: 'm',
				inputId: 'placed',
				nodeId: placedTarget.node,
				port: placedTarget.port
			})
		).toMatchObject({
			nodeId: opNodeId(placedTarget.node),
			edgeId: bindingId('placed', placedTarget)
		});
	});

test('prototype-named input IDs like constructor do not crash or leak inherited properties', () => {
	const raw = createStudyDoc(parameters);
	const renamed = {
		...raw,
		inputs: (raw.inputs ?? []).map((entry) =>
			entry.id === 'plan' ? { ...entry, id: 'constructor' } : entry
		)
	};
	const parsed = readGraphDoc(JSON.parse(JSON.stringify(renamed)));
	expect(parsed.ok).toBe(true);
	if (!parsed.ok) return;

	const controls: Record<string, readonly string[]> = { plan: ['grid'] };
	const graph = readEditorGraph(
		parsed.value,
		inputs,
		{},
		{
			input: (id) =>
				(readOwnRecord(controls, id) ?? []).map((entry) => ({
					id: entry,
					label: entry,
					kind: 'boolean' as const,
					value: true
				})),
			node: (node) => readNodeParameters(node, choices)
		}
	);
	const ctorNode = graph.nodes.find((node) => node.id === inputNodeId('constructor'));
	expect(ctorNode).toBeDefined();
	expect(ctorNode?.position).toBeUndefined();
	expect(ctorNode?.parameters).toEqual([]);
});

test('bindings to tower@2 can be disconnected and moved without removing sibling bindings', () => {
	const base = createStudyDoc(parameters);
	const doc: GraphDoc = {
		...base,
		nodes: [...base.nodes, ...['tower@2', 'tower@3'].map((id) => ({ id, op: 'connect' }))],
		inputs: [
			...(base.inputs ?? []),
			{ id: 'placed', kind: 'connection-specs', to: { node: 'tower@2', port: 'placed' } }
		]
	};
	const binding = readEditorGraph(doc, inputs, {}, describe).edges.find(
		({ to }) => to.node === opNodeId('tower@2')
	);
	if (!binding) throw new Error('Expected a binding to tower@2');
	const cut = applyStudyChange(doc, { kind: 'disconnect', edgeId: binding.id }, kinds);
	expect(cut.inputs).toEqual(base.inputs);
	const moved = applyStudyChange(
		doc,
		{
			kind: 'reconnect',
			edgeId: binding.id,
			from: binding.from,
			to: { node: opNodeId('tower@3'), port: 'placed' }
		},
		kinds
	);
	expect(moved.inputs).toEqual([
		...(base.inputs ?? []),
		{ id: 'placed', kind: 'connection-specs', to: { node: 'tower@3', port: 'placed' } }
	]);
});
