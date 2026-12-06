import { expect, test } from 'bun:test';
import type { GraphDoc, GraphOptions } from '../../../lib/core/dataflow';
import { readLoopAreaVector } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import {
	createArchitectureStudyEvaluator,
	readArchitectureStudyGraph
} from '../../../lib/world/architecture-studies';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { generate, readSinkStudy, sinkRanges } from './sink-study';
import { projectStudyAttachments } from './projection';

function study() {
	const { doc, inputs, geometry } = readSinkStudy(19, { twoHosts: true });
	const options: GraphOptions = { seed: 19, inputs };
	return { doc, options, geometry };
}

test('a guest seats in two hosts and retains its real founded load path at zero joint', () => {
	const { report } = readVariantAcceptance({
		generate,
		seeds: [19],
		paramChanges: [{ label: 'Zero joint', params: { twoHosts: true, clearanceM: 0 } }]
	});
	expect(report.variants[0].failures).toEqual([]);
	const result = readSinkStudy(19, { twoHosts: true, clearanceM: 0 });
	expect(result.geometry.sinks?.[0].entryFaces.map(({ face }) => face.body)).toEqual([
		'west',
		'middle'
	]);
	expect(result.gravity.balanced).toBe(true);
	expect(result.gravity.unsupported).toEqual([]);
});

test('a placed connection referencing a rejected aperture fails the graph', () => {
	const { doc, options, geometry } = study();
	const rejected = required(
		geometry.cutPorts.find(({ status }) => status === 'rejected'),
		'cut socket'
	);
	const result = readArchitectureStudyGraph(doc, {
		...options,
		inputs: {
			...options.inputs,
			placed: {
				revision: 'required-cut-socket',
				value: [
					{
						id: 'existing',
						kind: 'collar',
						source: 'placed',
						ends: [rejected.source, { module: 'roof-box', socket: 'end' }]
					}
				]
			}
		}
	});
	expect(result).toMatchObject({ ok: false, code: 'cut-port-rejected', nodeId: 'connect' });
});

test('unordered inserts cannot write the same body', () => {
	const { doc, inputs, layout, geometry } = readSinkStudy(19, { twoHosts: true });
	const options: GraphOptions = { seed: 19, inputs };
	expect(geometry.sinks?.length).toBeGreaterThan(0);
	const params = required(layout.inserts?.[0], 'cut parameters');
	const node = {
		id: 'insert-study-guests',
		op: 'body-insert',
		params: { ...params, version: 'body-model/1' }
	};
	const state = required(
		doc.edges.find(({ to }) => to.node === node.id && to.port === 'state'),
		'cut input'
	);
	const duplicate = { ...node, id: 'unordered-cut' };
	const conflict: GraphDoc = {
		...doc,
		nodes: [...doc.nodes.map((entry) => (entry.id === node.id ? node : entry)), duplicate],
		edges: [
			...doc.edges.filter(({ to }) => to.node !== node.id || to.port === 'state'),
			{ ...state, id: duplicate.id, to: { ...state.to, node: duplicate.id } }
		],
		outputs: { ...doc.outputs, secondCut: { node: duplicate.id, port: 'state' } }
	};
	expect(readArchitectureStudyGraph(conflict, options)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		nodeId: duplicate.id,
		message: expect.stringContaining('Unordered')
	});
});

test('revising a depth retains face ordering on a warm evaluator and through checkpoint resume', () => {
	const { doc, options } = study();
	const evaluator = createArchitectureStudyEvaluator();
	const edit: GraphDoc = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'sink-house'
				? {
						...node,
						params: {
							...(node.params as object),
							choices: { twoHosts: true, depthM: sinkRanges.depthM.max }
						}
					}
				: node
		)
	};
	expect(evaluator.evaluateGraph(doc, options).ok).toBe(true);
	const expected = evaluator.evaluateGraph(edit, options);
	const cold = readArchitectureStudyGraph(edit, options);
	if (!expected.ok || !cold.ok) throw new Error('Expected the edited graph to resolve');
	expect(expected.value.outputs.geometry).toEqual(cold.value.outputs.geometry);
	const budget = { stepLimit: 100, sliceSteps: 8 };
	const first = createArchitectureStudyEvaluator().advanceGraph(edit, budget, options);
	if (first.status !== 'paused') throw new Error('Expected an intermediate checkpoint');
	const resume = createArchitectureStudyEvaluator().advanceGraph(
		edit,
		{ ...budget, sliceSteps: 100 },
		options,
		JSON.parse(JSON.stringify(first.continuation))
	);
	if (resume.status !== 'complete')
		throw new Error(resume.status === 'error' ? resume.message : resume.status);
	expect(resume.output.outputs.geometry).toEqual(expected.value.outputs.geometry);
});

test('presence detects a reintroduced interior contact face at zero joint', () => {
	const generateWithInterior = (seed: number) => {
		const input = generate(seed, { twoHosts: true, clearanceM: 0 });
		const guest = 'roof-box';
		const raw = required(
			input.solids.find(({ body }) => body === guest),
			'roof solid'
		);
		const floor = required(
			raw.facesM.find((ring) => readLoopAreaVector(ring)[2] < 0),
			'roof floor'
		);
		const id = { body: guest, face: 'interior-floor' };
		return {
			...input,
			geometry: {
				...input.geometry,
				faces: [
					...input.geometry.faces,
					{
						id,
						source: id,
						parent: guest,
						frame: 'world',
						slot: 'guest' as const,
						role: 'exterior' as const,
						opening: null,
						outerM: floor,
						holesM: []
					}
				]
			}
		};
	};
	const { report } = readVariantAcceptance({
		generate: generateWithInterior,
		seeds: [19],
		paramChanges: [{ label: 'Hidden floor', params: {} }]
	});
	expect(report.variants[0].failures).toContainEqual(
		expect.objectContaining({
			rule: 'presence:sink',
			message: 'Resolved face lies inside occupied material'
		})
	);
});

test('a later placement cannot overwrite one of the cut bodies', () => {
	const { doc, options } = study();
	const wire = required(
		doc.edges.find(({ to }) => to.node === 'placed-site' && to.port === 'state'),
		'publish wire'
	);
	const id = 'late-host-placement';
	const edited: GraphDoc = {
		...doc,
		nodes: [
			...doc.nodes,
			{
				id,
				op: 'body-placement',
				params: {
					version: 'body-model/1',
					body: 'west',
					frame: 'world',
					profile: 'cell-union',
					fill: [1, 1, 1],
					setbackM: 0
				}
			}
		],
		edges: [
			...doc.edges.filter((edge) => edge !== wire),
			{ id, from: wire.from, to: { node: id, port: 'state' } },
			{ ...wire, from: { node: id, port: 'state' } }
		]
	};
	expect(readArchitectureStudyGraph(edited, options)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		nodeId: id,
		message: 'Body west must be placed before insertion or landing cuts'
	});
});

test.each(['missing', 'cut-rejected'] as const)('a span with a %s port fails the graph', (kind) => {
	const { doc, options, geometry } = study();
	const rejected = required(
		geometry.cutPorts.find(({ status }) => status === 'rejected'),
		'cut socket'
	);
	const end = kind === 'missing' ? { ...rejected.source, socket: 'missing' } : rejected.source;
	const previous = required(
		doc.edges.find(({ to }) => to.node === 'placed-site' && to.port === 'state'),
		'final body state'
	);
	const span = {
		id: 'rejected-span',
		op: 'body-span',
		params: {
			version: 'body-model/1',
			mode: 'deck',
			ends: [
				end,
				geometry.ports[0] && { module: geometry.ports[0].owner, socket: geometry.ports[0].socket }
			]
		}
	};
	const graph: GraphDoc = {
		...doc,
		nodes: [...doc.nodes, span],
		edges: [
			...doc.edges.filter((edge) => edge !== previous),
			{ ...previous, id: 'span-state', to: { node: span.id, port: 'state' } },
			{ ...previous, from: { node: span.id, port: 'state' } },
			{
				id: 'span-site',
				from: { node: 'occupied-site', port: 'structureSite' },
				to: { node: span.id, port: 'site' }
			}
		]
	};
	const result = readArchitectureStudyGraph(graph, options);
	expect(result.ok ? { ok: true } : result).toMatchObject({
		ok: false,
		code: 'cut-port-rejected',
		nodeId: span.id
	});
});

test('the module stage does not project the same sink pocket twice', () => {
	const { bodies, geometry } = readSinkStudy(19, { twoHosts: true });
	const pocket = geometry.faces.filter(({ role }) => role === 'pocket');
	expect(pocket.length).toBeGreaterThan(0);
	const projected = projectStudyAttachments({ geometry }, bodies);
	const ids = new Set(pocket.map(({ parent, slot }) => JSON.stringify([parent, slot])));
	expect(projected.some(({ id }) => ids.has(id))).toBe(false);
});
