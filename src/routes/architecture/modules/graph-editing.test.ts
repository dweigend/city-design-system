import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import {
	bodyPlacementDefaults,
	worldBodyFrame,
	type ModuleBody
} from '../../../lib/domain/module-body';
import {
	createBodyPlacementDoc,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
import {
	listArchitectureNodes,
	readShellStudy,
	readNodeParameters as readCatalogParameters
} from '../../../lib/world/architecture-studies';
import type { GraphEditorChange } from '../../../lib/ui/graph-editor';
import { createExample } from './example';
import { applyLimitedChange } from './study-limits';
import { projectStudy, projectStudyAttachments, readStudyGeometry } from './projection';
import {
	applyStudyChange,
	bindingId,
	edgeId,
	inputNodeId,
	opNodeId,
	readEditorGraph,
	readStudyConnectionIssue
} from './study-editor';
import { createStudyDoc, readNodeParameters, type StudyParameters } from './study-graph';
import { createStudyRunner, readExecutionKey } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';
import { studyInputs } from './study-model.svelte';

const parameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: 4,
	steps: 0,
	suggestions: true,
	system: 'stack'
};
const canonical = createStudyDoc(parameters);
const kinds = new Map(studyInputs.map(({ id, kind }) => [id, kind]));
const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };
const describe = {
	input: () => [],
	node: (node: GraphDoc['nodes'][number]) => readNodeParameters(node)
};

/** What the page draws for a document, with the bodies and foundations its run publishes. */
function draw(doc: GraphDoc) {
	const runner = createStudyRunner();
	const addressed = runner.readSite(doc, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, defaultLattice);
	const state = createExample(site);
	const bindings = {
		plan,
		edits: { revision: 'no-edits', value: new Map() },
		occupancy: { revision: runner.readRevision(state.occupancy), value: state.occupancy },
		placed: { revision: runner.readRevision(state.placed), value: state.placed }
	};
	const run = runner.readRun(doc, bindings);
	if (!run.ok) return { run, drawn: '' };
	const { occupancy, placed, bodies, foundations } = run.value;
	// The frame, the guide and the suggested passages show every layer a parameter can reach.
	const view = { system: 'frame', suggestions: true, guide: true, connecting: true };
	const geometry = readStudyGeometry(site, occupancy, bodies, foundations);
	const parts = projectStudy(site, { ...state, occupancy, placed }, view, run.value, geometry);
	return { run, drawn: JSON.stringify(parts), owner: [...state.occupancy.values()][0] };
}

const edit = (doc: GraphDoc, change: GraphEditorChange) => applyStudyChange(doc, change, kinds);

test('the editor refuses a self-loop and a loop with a readable reason and keeps the document', () => {
	const selfLoop: GraphEditorChange = {
		kind: 'connect',
		from: { node: opNodeId('grow-along-axis'), port: 'occupancy' },
		to: { node: opNodeId('grow-along-axis'), port: 'occupancy' }
	};
	const grown = createStudyDoc({ ...parameters, steps: 2 });
	expect(readStudyConnectionIssue(grown, selfLoop, kinds)).toBe('Growth cannot feed itself.');
	expect(edit(grown, selfLoop)).toBe(grown);
	const loop: GraphEditorChange = {
		kind: 'connect',
		from: { node: opNodeId('occupied-site'), port: 'occupancy' },
		to: { node: opNodeId('grow-along-axis'), port: 'occupancy' }
	};
	expect(readStudyConnectionIssue(grown, loop, kinds)).toBe(
		'Occupied site already depends on Growth; this wire would close a loop.'
	);
	expect(edit(grown, loop)).toBe(grown);
});

test('a bypass fans the external input out, leaves the bypassed node idle and deletable', () => {
	const bypass = edit(canonical, {
		kind: 'connect',
		from: { node: inputNodeId('occupancy'), port: 'value' },
		to: { node: opNodeId('occupied-site'), port: 'occupancy' }
	});
	const occupancy = bypass.inputs?.filter(({ id }) => id === 'occupancy') ?? [];
	expect(occupancy.map(({ to }) => to.node).sort()).toEqual(['grow-along-axis', 'occupied-site']);
	const graph = readEditorGraph(bypass, studyInputs, {}, describe);
	expect(graph.nodes.find(({ id }) => id === opNodeId('grow-along-axis'))?.idle).toBe(true);
	expect(new Set(graph.edges.map(({ id }) => id)).size).toBe(graph.edges.length);
	expect(draw(bypass).run.ok).toBe(true);

	const deleted = edit(bypass, { kind: 'delete', nodeId: opNodeId('grow-along-axis') });
	expect(deleted.nodes.some(({ op }) => op === 'grow-along-axis')).toBe(false);
	expect(
		deleted.edges.some(({ from, to }) => [from.node, to.node].includes('grow-along-axis'))
	).toBe(false);
	expect(deleted.inputs?.map(({ id }) => id).sort()).toEqual(['occupancy', 'placed', 'plan']);
	const left = readEditorGraph(deleted, studyInputs, {}, describe);
	expect(left.nodes.some(({ idle }) => idle)).toBe(false);
	expect(draw(deleted).run.ok).toBe(true);
	// Disconnecting one fanned-out binding keeps the other.
	const fanned = bindingId('occupancy', { node: 'occupied-site', port: 'occupancy' });
	const cut = edit(bypass, { kind: 'disconnect', edgeId: fanned });
	expect(cut.inputs?.filter(({ id }) => id === 'occupancy')).toHaveLength(1);
});

test('reconnect moves one end of a wire, and a refused move keeps the document', () => {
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
	const refused: GraphEditorChange = {
		kind: 'reconnect',
		edgeId: edgeId('addressed-site'),
		from: { node: opNodeId('address-space'), port: 'site' },
		to: { node: opNodeId('connect'), port: 'placed' }
	};
	expect(readStudyConnectionIssue(grown, refused, kinds)).toBe(
		'placed takes connection-specs, but site gives site.'
	);
	expect(edit(grown, refused)).toBe(grown);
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

test('the palette adds operations with authorable parameters as an idle node that the delete action removes', () => {
	for (const { op, label, requiresAddresses } of listArchitectureNodes()) {
		const added = edit(canonical, { kind: 'add', op, position: { x: 1, y: 2 } });
		if (requiresAddresses) {
			expect(added).toBe(canonical);
			continue;
		}
		const node = added.nodes.find(({ id }) => !canonical.nodes.some((old) => old.id === id));
		expect(node).toMatchObject({ op, position: { x: 1, y: 2 } });
		const shown = readEditorGraph(added, studyInputs, {}, describe).nodes.find(
			({ id }) => id === opNodeId(node?.id ?? '')
		);
		expect(shown).toMatchObject({ idle: true });
		expect(shown?.label.startsWith(label)).toBe(true);
		// An idle node stays out of the run, so the study keeps drawing.
		expect(readExecutionKey(added)).toBe(readExecutionKey(canonical));
		expect(edit(added, { kind: 'delete', nodeId: opNodeId(node?.id ?? '') })).toEqual(canonical);
	}
});

const settle = (doc: GraphDoc, nodeId: string, parameterId: string, value: unknown) =>
	edit(doc, {
		kind: 'parameter',
		nodeId: opNodeId(nodeId),
		parameterId,
		value
	} as GraphEditorChange);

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

test('each node parameter of the study and of a placed body changes the picture within its range', () => {
	const owner = draw(canonical).owner as ModuleBody['id'];
	const grown = createStudyDoc({ ...parameters, storeys: 12, steps: 12 });
	const body = readBodyDoc(owner);
	const unchanged: string[] = [];
	for (const doc of [canonical, grown, body])
		for (const node of doc.nodes) {
			// Growth acts only while the core grows, so its settings are measured on a grown study.
			if ((doc === grown) !== (node.op === 'grow-along-axis')) continue;
			for (const parameter of readNodeParameters(node)) {
				// The ends and the start value: a valid placement may refuse one end, as when a
				// shifted body would overlap its neighbour.
				const values: unknown[] =
					parameter.kind === 'number'
						? [parameter.min, parameter.value, parameter.max]
						: parameter.kind === 'boolean'
							? [false, true]
							: parameter.options.slice(0, 2).map(({ value }) => value);
				const drawn = values
					.map((value) => draw(settle(doc, node.id, parameter.id, value)))
					.flatMap(({ run, drawn }) => (run.ok ? [drawn] : []));
				if (new Set(drawn).size < 2) unchanged.push(`${node.op}.${parameter.id}`);
			}
		}
	expect(unchanged).toEqual([]);
});

test('editor parameters derive from the registry for every node, with readable titles', () => {
	const owner = draw(canonical).owner as string;
	const doc = readBodyDoc(owner);
	const graph = readEditorGraph(doc, studyInputs, {}, describe);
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

test('the stage projects graph attachments beyond the module bodies', () => {
	const face = (role: BodyModelGeometry['faces'][number]['role'], slot: string) => ({
		id: { body: 'b', face: role },
		slot,
		role,
		parent: 'b',
		frame: 'world',
		source: { body: 'b', face: role },
		opening: null,
		outerM: [
			[0, 0, 0],
			[1, 0, 0],
			[1, 1, 0]
		] as const,
		holesM: []
	});
	const geometry = {
		slots: ['module', 'shell'],
		faces: [face('exterior', 'module'), face('shell', 'shell')],
		ports: [],
		cutPorts: [],
		openings: [],
		datums: [],
		links: []
	} as unknown as BodyModelGeometry;
	const drawn = projectStudyAttachments({ geometry });
	expect(drawn.map(({ id }) => id)).toEqual(['["b","shell"]']);
	expect(
		projectStudyAttachments({ geometry: { ...geometry, faces: [face('exterior', 'module')] } })
	).toEqual([]);
	expect(projectStudyAttachments({})).toEqual([]);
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
