import { graphDefaults } from '$lib/world/architecture-graph';
import { expect, test } from 'bun:test';
import { defaultLattice } from '../../../config/module-study';
import { readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { bodyPlacementDefaults, worldBodyFrame } from '../../../lib/domain/module-body';
import { type GraphEditorChange } from '../../../lib/ui/graph-editor';
import {
	createArchitecturePipelineDoc,
	createBodyPlacementDoc,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
import {
	createEditedStudyPlacementDoc,
	readArchitectureStudyGraph,
	readNodeParameters as readCatalogParameters,
	readPierceStudy,
	readShellStudy,
	readSpanStudy
} from '../../../lib/world/architecture-studies';
import { createExample } from './example';
import {
	applyStudyChange,
	bindingId,
	edgeId,
	inputNodeId,
	opNodeId,
	readEditorGraph,
	readOwnRecord,
	readStudyConnectionIssue,
	readStudyDiagnostic
} from './study-editor';
import {
	createStudyDoc,
	normalizeStudyDoc,
	readNodeParameters,
	readPrimaryNode,
	readStudyParameters,
	resetStudyGrowth,
	setStudyParameter
} from './study-graph';
import { applyLimitedChange } from './study-limits';
import { studyInputs } from './study-model.svelte';
import { generateStudyHouse } from './study-random-house';
import { createStudyRunner, readExecutionKey } from '../../../lib/world/architecture-studies';
import { readStudySite, studySizing } from './study-site';
import {
	canonical,
	parameters,
	plan,
	readStudy,
	roundTrip,
	studyBindings
} from './study-test-fixture';

const kinds = new Map(studyInputs.map(({ id, kind }) => [id, kind]));

const placedTarget = { node: 'connect', port: 'placed' };
const editor = {
	input: () => [],
	node: (node: GraphDoc['nodes'][number]) => readNodeParameters(node)
};
const edit = (doc: GraphDoc, change: GraphEditorChange) => applyStudyChange(doc, change, kinds);
const port = (node: string, port: string) => ({ node: opNodeId(node), port });
const connect = (from: ReturnType<typeof port>, to: ReturnType<typeof port>) =>
	({ kind: 'connect', from, to }) as const;

/** A second bear node ahead of the primary one, fed by the same wires and feeding no output. */
function withSecondBear(doc: GraphDoc): GraphDoc {
	const copy = { id: 'bear-2', op: 'bear', params: { system: 'frame' } };
	const fed = doc.edges.filter(({ to }) => to.node === 'bear');
	const wires = fed.map((edge) => ({
		...edge,
		id: `${edge.id}-2`,
		to: { ...edge.to, node: 'bear-2' }
	}));
	return {
		...doc,
		nodes: [copy, ...doc.nodes],
		edges: [...doc.edges, ...wires],
		outputs: { ...doc.outputs, comparisonLayout: { node: copy.id, port: 'layout' } }
	};
}

function systemOf(doc: GraphDoc, id: string) {
	const graph = readEditorGraph(doc, studyInputs, {}, editor);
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

test('document IDs in editor namespaces are distinct and diagnostics identify their endpoints', () => {
	for (const [node, edge] of [
		['in:plan', 'bind:placed'],
		['input:plan', 'input:placed']
	] as const) {
		const doc = rename(canonical, 'bear', node, 'member-graph', edge);
		const graph = readEditorGraph(doc, studyInputs, {}, editor);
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
	}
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
		studyInputs,
		{},
		{
			input: (id) =>
				(readOwnRecord(controls, id) ?? []).map((entry) => ({
					id: entry,
					label: entry,
					kind: 'boolean' as const,
					value: true
				})),
			node: (node) => readNodeParameters(node)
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
	const binding = readEditorGraph(doc, studyInputs, {}, editor).edges.find(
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

test.each([
	[
		connect(port('grow-along-axis', 'occupancy'), port('grow-along-axis', 'occupancy')),
		'Growth cannot feed itself.'
	],
	[
		connect(port('occupied-site', 'occupancy'), port('grow-along-axis', 'occupancy')),
		'Occupied site already depends on Growth; this wire would close a loop.'
	],
	[
		connect(port('bear', 'loads'), port('gravity', 'graph')),
		'graph takes member-graph, but loads gives loads.'
	],
	[
		{
			...connect(port('address-space', 'site'), port('connect', 'placed')),
			kind: 'reconnect',
			edgeId: edgeId('addressed-site')
		},
		'placed takes connection-specs, but site gives site.'
	]
] as const)('rejects a wire and preserves the document: %j → %s', (change, message) => {
	const grown = createStudyDoc({ ...parameters, steps: 2 });
	expect(readStudyConnectionIssue(grown, change, kinds)).toBe(message);
	expect(edit(grown, change)).toBe(grown);
});

test('adds, wires, edits and exports an active growth node', () => {
	const added = edit(canonical, { kind: 'add', op: 'grow-along-axis', position: { x: 1, y: 2 } });
	const id = 'grow-along-axis-2';
	expect(
		readEditorGraph(added, studyInputs, {}, editor).nodes.find((node) => node.id === opNodeId(id))
	).toMatchObject({ label: 'Growth 2', idle: true });
	expect(readExecutionKey(added)).toBe(readExecutionKey(canonical));
	expect(edit(added, { kind: 'delete', nodeId: opNodeId(id) })).toEqual(canonical);
	expect(edit(canonical, { kind: 'add', op: 'external-stair' })).toBe(canonical);

	let wired = edit(added, connect(port('address-space', 'site'), port(id, 'site')));
	for (const input of ['occupancy', 'edits'])
		wired = edit(wired, connect({ node: inputNodeId(input), port: 'value' }, port(id, input)));
	wired = edit(wired, connect(port(id, 'occupancy'), port('occupied-site', 'occupancy')));
	const tuned = edit(wired, {
		kind: 'parameter',
		nodeId: opNodeId(id),
		parameterId: 'steps',
		value: 3
	});
	const imported = roundTrip(tuned);
	expect(imported.nodes.find((node) => node.id === id)).toMatchObject({
		params: { steps: 3 },
		position: { x: 1, y: 2 }
	});
	expect(new Set(imported.edges)).toEqual(new Set(wired.edges));
	expect(new Set(imported.inputs)).toEqual(new Set(wired.inputs));
	const runner = createStudyRunner();
	const run = runner.readRun(
		imported,
		studyBindings(runner, { occupancy: new Map(), placed: [], counter: 1 })
	);
	expect(run.ok && run.value.occupancy.size).toBeGreaterThan(0);
});

test('a bypass fans the external input out, leaves the bypassed node idle and deletable', () => {
	const bypass = edit(canonical, {
		kind: 'connect',
		from: { node: inputNodeId('occupancy'), port: 'value' },
		to: { node: opNodeId('occupied-site'), port: 'occupancy' }
	});
	const occupancy = bypass.inputs?.filter(({ id }) => id === 'occupancy') ?? [];
	expect(occupancy.map(({ to }) => to.node).sort()).toEqual(['grow-along-axis', 'occupied-site']);
	const graph = readEditorGraph(bypass, studyInputs, {}, editor);
	expect(graph.nodes.find(({ id }) => id === opNodeId('grow-along-axis'))?.idle).toBe(true);
	expect(graph.nodes.find(({ id }) => id === opNodeId('grow-along-axis'))?.parameters).toEqual([]);
	expect(new Set(graph.edges.map(({ id }) => id)).size).toBe(graph.edges.length);
	const runner = createStudyRunner();
	expect(
		runner.readRun(bypass, studyBindings(runner, { occupancy: new Map(), placed: [], counter: 1 }))
			.ok
	).toBe(true);

	const deleted = edit(bypass, { kind: 'delete', nodeId: opNodeId('grow-along-axis') });
	expect(deleted.nodes.some(({ op }) => op === 'grow-along-axis')).toBe(false);
	expect(
		deleted.edges.some(({ from, to }) => [from.node, to.node].includes('grow-along-axis'))
	).toBe(false);
	expect(deleted.inputs?.map(({ id }) => id).sort()).toEqual(['occupancy', 'placed', 'plan']);
	const left = readEditorGraph(deleted, studyInputs, {}, editor);
	expect(left.nodes.some(({ idle }) => idle)).toBe(false);
	expect(
		runner.readRun(deleted, studyBindings(runner, { occupancy: new Map(), placed: [], counter: 2 }))
			.ok
	).toBe(true);

	// Disconnecting one fanned-out binding keeps the other.
	const fanned = bindingId('occupancy', { node: 'occupied-site', port: 'occupancy' });
	const cut = edit(bypass, { kind: 'disconnect', edgeId: fanned });
	expect(cut.inputs?.filter(({ id }) => id === 'occupancy')).toHaveLength(1);
});

test('reconnect moves a wire and replaces the previous writer', () => {
	const grown = createStudyDoc({ ...parameters, steps: 2 });
	const moved = edit(grown, {
		kind: 'reconnect',
		edgeId: edgeId('addressed-site'),
		from: { node: opNodeId('address-space'), port: 'site' },
		to: { node: opNodeId('grow-along-axis'), port: 'site' }
	});
	expect(moved.edges).toHaveLength(grown.edges.length - 1);
	expect(moved.edges.some(({ id }) => id === 'addressed-site')).toBe(false);
	expect(
		moved.edges.filter(({ to }) => to.node === 'grow-along-axis' && to.port === 'site')
	).toHaveLength(1);
});

test('an imported input keeps its kind when its only wire moves, and an @ in its ID', () => {
	const imported: GraphDoc = {
		...canonical,
		inputs: [
			...(canonical.inputs ?? []).filter(({ id }) => id !== 'occupancy'),
			{ id: 'cells@v1', kind: 'occupancy', to: { node: 'grow-along-axis', port: 'occupancy' } }
		]
	};
	const moved = edit(imported, {
		kind: 'reconnect',
		edgeId: bindingId('cells@v1', { node: 'grow-along-axis', port: 'occupancy' }),
		from: { node: inputNodeId('cells@v1'), port: 'value' },
		to: { node: opNodeId('occupied-site'), port: 'occupancy' }
	});
	expect(moved.inputs?.find(({ id }) => id === 'cells@v1')).toMatchObject({
		kind: 'occupancy',
		to: { node: 'occupied-site', port: 'occupancy' }
	});
	const cut = edit(moved, {
		kind: 'disconnect',
		edgeId: bindingId('cells@v1', { node: 'occupied-site', port: 'occupancy' })
	});
	expect(cut.inputs?.some(({ id }) => id === 'cells@v1')).toBe(false);
});

test('the slider limits a seeded recipe edit from the displayed value', () => {
	const study = readShellStudy(19);
	const node = study.doc.nodes.find(({ op }) => op === 'shell-ensemble');
	if (!node) throw new Error('Expected a shell recipe');
	const field = 'choices.offsetM';
	const parameter = readCatalogParameters(node, study).find(({ id }) => id === field);
	if (parameter?.kind !== 'number') throw new Error('Expected a numeric offset');
	const start = study.choices.offsetM;
	const accepted = start + parameter.step;
	const invalid = start + 2 * parameter.step;
	const readOffset = (doc: GraphDoc) =>
		(doc.nodes.find(({ id }) => id === node.id)?.params as { choices?: { offsetM?: number } })
			.choices?.offsetM ?? start;
	const changed = applyLimitedChange(
		study.doc,
		{ kind: 'parameter', nodeId: opNodeId(node.id), parameterId: field, value: invalid },
		new Map(),
		(doc) => readOffset(doc) <= accepted,
		{ [node.id]: study }
	);
	expect(readOffset(changed)).toBeCloseTo(accepted, 12);
});

test('sidebar settings round-trip through the document and invalid values fall back', () => {
	const doc = setStudyParameter(createStudyDoc(parameters), 'system', 'frame');
	expect(
		readStudyParameters(doc, parameters, {
			lattices: [defaultLattice, 'braced'],
			systems: ['frame', 'stack']
		}).system
	).toBe('frame');
	const broken = setStudyParameter(doc, 'lattice', 'spiral' as typeof defaultLattice);
	expect(
		readStudyParameters(broken, parameters, {
			lattices: [defaultLattice, 'braced'],
			systems: ['frame', 'stack']
		}).lattice
	).toBe(defaultLattice);
});

test('an unbound input stays in the editor and can be wired again', () => {
	const doc = applyStudyChange(
		createStudyDoc(parameters),
		{ kind: 'disconnect', edgeId: bindingId('placed', { node: 'connect', port: 'placed' }) },
		kinds
	);
	const graph = readEditorGraph(doc, studyInputs, {}, { input: () => [], node: () => [] });
	expect(graph.nodes.some(({ id }) => id === inputNodeId('placed'))).toBe(true);
	expect(
		graph.edges.some(({ id }) => id === bindingId('placed', { node: 'connect', port: 'placed' }))
	).toBe(false);
	const bound = applyStudyChange(
		doc,
		{
			kind: 'connect',
			from: { node: inputNodeId('placed'), port: 'value' },
			to: { node: opNodeId('connect'), port: 'placed' }
		},
		kinds
	);
	expect(bound.inputs).toContainEqual({
		id: 'placed',
		kind: 'connection-specs',
		to: { node: 'connect', port: 'placed' }
	});
});

test('a generated tower graph stays serializable after changing its plan or subdivision', () => {
	const { lattice, storeys, basement, growth, suggestions, run } = generateStudyHouse('15');
	const generated = createStudyDoc(
		{ lattice, storeys, basement, steps: growth.steps, suggestions, system: run.system },
		growth
	);
	expect(readPrimaryNode(generated, 'steps')?.params).toHaveProperty('anchor', growth.anchor);
	const changed = resetStudyGrowth(generated);
	expect(readPrimaryNode(roundTrip(changed), 'steps')?.params).toEqual({
		steps: growth.steps,
		branchStoreys: graphDefaults.growthBranchStoreys
	});
});

test('importing and editing a body preserves attachment nodes and their wiring on export', () => {
	const span = readSpanStudy(1, { mode: 'deck' });
	const pierce = readPierceStudy(1, { core: 'tower', selection: 'rule' });
	const link = span.geometry.links.find(({ role }) => role === 'deck');
	if (!link || !pierce.layout.inserts?.length) throw new Error('Expected span and pierce evidence');
	const target = { ...bodyPlacementDefaults, body: 'west' };
	const source = createBodyPlacementDoc(
		createStudyDoc({ lattice: 'box', storeys: 3, steps: 0, suggestions: false, system: 'stack' }),
		[target],
		pierce.layout.frames,
		pierce.layout.inserts,
		[{ mode: 'deck', ends: link.ends }],
		[{ seat: link.ends[0], bearing: link.ends[1] }],
		[pierce.shell]
	);
	const imported = normalizeStudyDoc(roundTrip(source));
	const exported = roundTrip(
		createEditedStudyPlacementDoc(imported, target.body, { setbackM: 0.1 })
	);
	const attachmentOps = ['body-span', 'body-shell', 'body-insert', 'body-support'];
	const attachments = imported.nodes.filter(({ op }) => attachmentOps.includes(op));
	expect(new Set(attachments.map(({ op }) => op))).toEqual(new Set(attachmentOps));
	expect(pierce.layout.inserts.some(({ mode }) => mode === 'pierce')).toBe(true);
	expect(exported.nodes.filter(({ op }) => attachmentOps.includes(op))).toEqual(attachments);
	expect(exported.edges).toEqual(imported.edges);
	expect(exported.outputs).toEqual(imported.outputs);
	expect(exported.nodes.find(({ op }) => op === 'body-placement')?.params).toMatchObject({
		body: 'west',
		setbackM: 0.1
	});
});

test('a seeded span keeps its graph and its other placement settings when a body is edited', () => {
	const seed = 1;
	const original = readSpanStudy(seed, { mode: 'deck' });
	const imported = normalizeStudyDoc(roundTrip(original.doc));
	const edited = roundTrip(createEditedStudyPlacementDoc(imported, 'west', { setbackM: 0.05 }));
	expect(edited.edges).toEqual(imported.edges);
	expect(edited.nodes.filter(({ op }) => op !== 'place-study-bodies')).toEqual(
		imported.nodes.filter(({ op }) => op !== 'place-study-bodies')
	);
	const run = readArchitectureStudyGraph(edited, { seed, inputs: original.inputs });
	if (!run.ok) throw new Error(run.message);
	const geometry = run.value.outputs.geometry as BodyModelGeometry;
	expect(geometry.links.find(({ role }) => role === 'deck')?.ends).toEqual(
		original.geometry.links.find(({ role }) => role === 'deck')?.ends
	);
	expect(geometry.faces.filter(({ parent }) => parent === 'west')).not.toEqual(
		original.geometry.faces.filter(({ parent }) => parent === 'west')
	);
	const frames = (faces: BodyModelGeometry['faces']) =>
		new Set(faces.filter(({ parent }) => parent === 'west').map(({ frame }) => frame));
	expect(frames(geometry.faces)).toEqual(frames(original.geometry.faces));
});

test.each([
	['site', 'bear', 'layout'],
	['connections', 'gravity', 'gravity'],
	['foundations', 'occupied-site', 'occupancy'],
	['placed', 'grow-along-axis', 'occupancy'],
	...['layout', 'graph', 'loads', 'gravity'].map(
		(name) => [name, 'connect', 'connections'] as const
	)
] as const)(
	'a malformed %s output is reported and the canonical graph draws',
	(outputName, nodeId, port) => {
		const outputs = { ...canonical.outputs, [outputName]: { node: nodeId, port } };
		const { liveSite, liveRun, run, draw } = readStudy(
			normalizeStudyDoc({ ...canonical, outputs })
		);
		const diagnostic = { ok: false, code: 'output-kind-mismatch', nodeId, port, outputName };
		expect(liveRun).toMatchObject(diagnostic);
		if (outputName === 'site') expect(liveSite).toMatchObject(diagnostic);
		else expect(liveSite.ok).toBe(true);
		if (!liveRun.ok)
			expect(readStudyDiagnostic(liveRun)).toMatchObject({ nodeId: opNodeId(nodeId), port });
		expect(run.ok && Array.isArray(run.value.placed)).toBe(true);
		expect(draw()).toEqual(readStudy(canonical).draw());
	}
);

test('an imported legacy graph uses direct occupancy and can raise its address space to 30 storeys', () => {
	const doc = createArchitecturePipelineDoc({
		addressSpace: {
			lattice: defaultLattice,
			sizing: { datumZ: studySizing.datumZ, levelHeightM: studySizing.levelHeightM }
		},
		system: parameters.system,
		suggestions: parameters.suggestions
	});
	const imported = roundTrip(doc);
	const normalized = normalizeStudyDoc(imported);
	expect(normalized.nodes.find(({ op }) => op === 'address-space')?.params).toMatchObject({
		sizing: { maxLevels: graphDefaults.maxStoreys }
	});
	const tall = setStudyParameter(imported, 'storeys', 30);
	const runner = createStudyRunner();
	const addressed = runner.readSite(tall, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	expect(addressed.value.columns.every(({ levels }) => levels === 30)).toBe(true);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const run = runner.readRun(tall, studyBindings(runner, createExample(site)));
	expect(run.ok && run.value.occupancy.size).toBeGreaterThan(0);
});

function readBodyDoc(owner: string) {
	return createBodyPlacementDoc(
		canonical,
		[{ ...bodyPlacementDefaults, body: owner, frame: 'turned' }],
		[
			{
				frame: 'turned',
				parent: worldBodyFrame.frame,
				pivotM: worldBodyFrame.originM,
				offsetM: worldBodyFrame.originM,
				yawRad: worldBodyFrame.yawRad
			}
		]
	);
}

test('editor parameters derive from the registry for every node, with readable titles', () => {
	const owner = 'm1';
	const doc = readBodyDoc(owner);
	const graph = readEditorGraph(doc, studyInputs, {}, editor);
	for (const node of doc.nodes) {
		const shown = graph.nodes.find(({ id }) => id === opNodeId(node.id));
		// The branch height shows only while the tower grows; the canonical study does not.
		const live = readCatalogParameters(node).filter(
			({ id }) => node.op !== 'grow-along-axis' || id !== 'branchStoreys'
		);
		expect(shown?.parameters?.map(({ id }) => id)).toEqual(live.map(({ id }) => id));
		expect(shown?.label).not.toMatch(/[[\]{}"]/);
	}
	expect(graph.nodes.find(({ op }) => op === 'body-placement')?.label).toBe(`Body ${owner}`);
	expect(graph.nodes.find(({ op }) => op === 'body-frame')?.label).toBe('Frame turned');
	const address = canonical.nodes.find(({ op }) => op === 'address-space');
	const capped = address && readNodeParameters(address, {}, { storeyCap: 6 });
	expect(capped?.find(({ id }) => id === 'storeys')).toMatchObject({ max: 6 });
});
