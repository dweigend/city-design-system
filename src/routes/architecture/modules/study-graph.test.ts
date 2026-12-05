import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
import { createExample } from './example';
import { projectStudy } from './projection';
import {
	applyStudyChange,
	readStudyConnectionIssue,
	bindingId,
	edgeId,
	inputNodeId,
	opNodeId,
	readEditorGraph,
	readStudyDiagnostic
} from './study-editor';
import {
	createStudyDoc,
	readPrimaryNode,
	readStudyParameters,
	resetStudyGrowth,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { generateStudyHouse } from './study-random-house';
import { createStudyRunner } from './study-runner';
import { createSite, createStudyPlan, readStudySite } from './study-site';

const parameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: 4,
	steps: 0,
	suggestions: true,
	system: 'stack'
};
const choices = { lattices: [defaultLattice, 'braced'], systems: ['frame', 'stack'] };
const kinds = new Map([
	['plan', 'plan'],
	['occupancy', 'occupancy'],
	['placed', 'connection-specs']
]);

function setup(doc: GraphDoc = createStudyDoc(parameters)) {
	const runner = createStudyRunner();
	const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };
	const addressed = runner.readSite(doc, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const state = createExample(site);
	const bindings = {
		plan,
		edits: { revision: 'no-edits', value: new Map() },
		occupancy: { revision: runner.readRevision(state.occupancy), value: state.occupancy },
		placed: { revision: runner.readRevision(state.placed), value: state.placed }
	};
	return { runner, site, state, bindings };
}

test('the graph run draws the same study as the direct operations', () => {
	const { runner, site, state, bindings } = setup();
	expect(site.space.cells.map(({ id }) => id)).toEqual(
		createSite(defaultPlanGrid, defaultLattice).space.cells.map(({ id }) => id)
	);
	for (const system of ['stack', 'frame']) {
		const doc = setStudyParameter(createStudyDoc(parameters), 'system', system);
		const run = runner.readRun(doc, bindings);
		if (!run.ok) throw new Error(run.message);
		const view = { system, suggestions: true, guide: false };
		expect(projectStudy(site, state, view, run.value)).toEqual(projectStudy(site, state, view));
	}
});

test('sidebar settings round-trip through the document and invalid values fall back', () => {
	const doc = setStudyParameter(createStudyDoc(parameters), 'system', 'frame');
	expect(readStudyParameters(doc, parameters, choices).system).toBe('frame');
	const broken = setStudyParameter(doc, 'lattice', 'spiral' as typeof defaultLattice);
	expect(readStudyParameters(broken, parameters, choices).lattice).toBe(defaultLattice);
});

test('a moved node keeps the run and travels in the JSON', () => {
	const { runner, bindings } = setup();
	const doc = createStudyDoc(parameters);
	const moved = applyStudyChange(
		doc,
		{ kind: 'move', nodeId: opNodeId('bear'), position: { x: 12, y: 34 } },
		kinds
	);
	expect(runner.readRun(moved, bindings)).toBe(runner.readRun(doc, bindings));
	const read = readGraphDoc(JSON.parse(encodeGraphDoc(moved)));
	expect(read.ok && read.value.nodes.find(({ id }) => id === 'bear')?.position).toEqual({
		x: 12,
		y: 34
	});
});

test('a cut wire is a declared missing input on its port, and rewiring restores the run', () => {
	const { runner, bindings } = setup();
	const doc = createStudyDoc(parameters);
	const cut = applyStudyChange(doc, { kind: 'disconnect', edgeId: edgeId('member-graph') }, kinds);
	const failed = runner.readRun(cut, bindings);
	expect(failed.ok).toBe(false);
	if (failed.ok) return;
	expect(readStudyDiagnostic(failed)).toMatchObject({
		code: 'missing-input',
		nodeId: opNodeId('gravity'),
		port: 'graph'
	});
	const rewired = applyStudyChange(
		cut,
		{
			kind: 'connect',
			from: { node: opNodeId('bear'), port: 'graph' },
			to: { node: opNodeId('gravity'), port: 'graph' }
		},
		kinds
	);
	expect(runner.readRun(rewired, bindings).ok).toBe(true);
});

test('the editor refuses a wire between different kinds, and an imported one is reported on that wire', () => {
	const { runner, bindings } = setup();
	const original = createStudyDoc(parameters);
	const change = {
		kind: 'connect',
		from: { node: opNodeId('bear'), port: 'loads' },
		to: { node: opNodeId('gravity'), port: 'graph' }
	} as const;
	expect(readStudyConnectionIssue(original, change, kinds)).toBe(
		'graph takes member-graph, but loads gives loads.'
	);
	expect(applyStudyChange(original, change, kinds)).toBe(original);
	const doc = {
		...original,
		edges: original.edges.map((edge) =>
			edge.to.node === 'gravity' && edge.to.port === 'graph'
				? { ...edge, from: { node: 'bear', port: 'loads' } }
				: edge
		)
	};
	const failed = runner.readRun(doc, bindings);
	expect(!failed.ok && readStudyDiagnostic(failed)).toMatchObject({ code: 'port-type-mismatch' });
	expect(!failed.ok && readStudyDiagnostic(failed).edgeId).toStartWith('edge:');
});

test('an unbound input stays in the editor and can be wired again', () => {
	const doc = applyStudyChange(
		createStudyDoc(parameters),
		{ kind: 'disconnect', edgeId: bindingId('placed', { node: 'connect', port: 'placed' }) },
		kinds
	);
	const inputs = [...kinds].map(([id, kind]) => ({ id, kind }));
	const graph = readEditorGraph(doc, inputs, {}, { input: () => [], node: () => [] });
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
	const read = readGraphDoc(JSON.parse(encodeGraphDoc(changed)));
	expect(read.ok).toBe(true);
	if (!read.ok) throw new Error(read.message);
	expect(readPrimaryNode(read.value, 'steps')?.params).toEqual({
		steps: growth.steps,
		branchStoreys: defaults.growthBranchStoreys
	});
});
