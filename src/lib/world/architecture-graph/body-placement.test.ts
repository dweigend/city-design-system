import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type Op } from '../../core/dataflow';
import { bounds, measureOffsetDot, size } from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	bodyPlacementDefaults,
	type BodyPlacementParameters,
	type ModuleBody
} from '../../domain/module-body';
import {
	architecturePipelineRegistry,
	createArchitectureGraphEvaluator,
	createBodyPlacementDoc,
	readArchitectureGraph,
	type BodyModelGeometry
} from './index';
import { pipelineExample } from './example';

const identity = { ...bodyPlacementDefaults, body: 'm1' } satisfies BodyPlacementParameters;
const partial = {
	...identity,
	fill: [0.5, 0.75, 0.6],
	setbackM: 0.2
} satisfies BodyPlacementParameters;

function readExample() {
	const { doc, options, evaluation } = pipelineExample();
	if (!evaluation.ok) throw new RangeError(evaluation.message);
	return { doc, options, evaluation: evaluation.value };
}

test('absent and explicit identity placement retain the legacy body, ports and pipeline results', () => {
	const { doc, options, evaluation } = readExample();
	const placedDoc = createBodyPlacementDoc(doc, [identity]);
	const explicit = readArchitectureGraph(placedDoc, options);
	if (!explicit.ok) throw new RangeError(explicit.message);
	const legacy = (
		evaluation.nodes['occupied-site'] as { structureSite: { bodies: readonly ModuleBody[] } }
	).structureSite;
	expect(explicit.value.outputs.bodies).toStrictEqual(legacy.bodies);
	for (const output of ['occupancy', 'connections', 'layout', 'loads', 'transfers', 'gravity'])
		expect(explicit.value.outputs[output]).toStrictEqual(evaluation.outputs[output]);
	expect(JSON.stringify(createBodyPlacementDoc(placedDoc, []))).toBe(JSON.stringify(doc));
});

test('partial fill moves the actual face and aperture while preserving the nominal addresses', () => {
	const { doc, options } = readExample();
	const result = readArchitectureGraph(createBodyPlacementDoc(doc, [partial]), options);
	if (!result.ok) throw new RangeError(result.message);
	const legacy = (
		result.value.nodes['occupied-site'] as { structureSite: { bodies: readonly ModuleBody[] } }
	).structureSite.bodies;
	const [body, untouched] = result.value.outputs.bodies as readonly ModuleBody[];
	expect(untouched).toStrictEqual(legacy[1]);
	expect(body.cells).toEqual(legacy[0].cells);
	expect(body.patches.map(({ id, loop, across }) => ({ id, loop, across }))).toEqual(
		legacy[0].patches.map(({ id, loop, across }) => ({ id, loop, across }))
	);
	expect(body.ports.map(({ socket, role }) => ({ socket, role }))).toEqual(
		legacy[0].ports.map(({ socket, role }) => ({ socket, role }))
	);
	const extent = size(required(bounds(body.patches.flatMap(({ inset }) => inset)), 'body extent'));
	const before = size(
		required(bounds(legacy[0].patches.flatMap(({ inset }) => inset)), 'legacy extent')
	);
	expect(extent[0]).toBeCloseTo(before[0] * partial.fill[0] - 2 * partial.setbackM);
	expect(extent[1]).toBeCloseTo(before[1] * partial.fill[1] - 2 * partial.setbackM);
	expect(extent[2]).toBeCloseTo(before[2] * partial.fill[2]);
	for (const { socket, frame } of body.ports) {
		const face = required(
			body.patches.find(({ id }) => id === socket),
			'port face'
		);
		expect(measureOffsetDot(face.normal, face.inset[0], frame.origin)).toBeCloseTo(0);
	}
});

test('an edited fill agrees with a cold run and survives JSON checkpoint resumption', () => {
	const { doc, options } = readExample();
	const evaluator = createArchitectureGraphEvaluator();
	const initial = createBodyPlacementDoc(doc, [identity]);
	expect(evaluator.evaluateGraph(initial, options).ok).toBe(true);
	const edited = createBodyPlacementDoc(initial, [partial]);
	const cold = readArchitectureGraph(edited, options);
	const warm = evaluator.evaluateGraph(edited, options);
	expect(cold.ok).toBe(true);
	if (!cold.ok || !warm.ok) throw new RangeError('Expected both evaluations');
	expect(warm.value.outputs.geometry).toEqual(cold.value.outputs.geometry);
	const budget = { stepLimit: edited.nodes.length, sliceSteps: 1 };
	let run = evaluator.advanceGraph(edited, budget, options);
	while (run.status === 'paused')
		run = evaluator.advanceGraph(
			edited,
			budget,
			options,
			JSON.parse(JSON.stringify(run.continuation))
		);
	if (run.status !== 'complete') throw new RangeError(`Expected resumed result, got ${run.status}`);
	expect(run.output.outputs.geometry).toEqual(cold.value.outputs.geometry);
	expect(run.output.outputs.gravity).toEqual(cold.value.outputs.gravity);
});

test('invalid placement versions and duplicate body writers produce addressed failures', () => {
	const { doc, options } = readExample();
	const explicit = createBodyPlacementDoc(doc, [partial]);
	const wrongVersion = {
		...explicit,
		nodes: explicit.nodes.map((node) =>
			node.op === 'body-placement'
				? { ...node, params: { ...partial, version: 'body-model/2' } }
				: node
		)
	};
	expect(readArchitectureGraph(wrongVersion, options)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: expect.stringContaining('body-model/1')
	});

	const node = required(
		explicit.nodes.find(({ op }) => op === 'body-placement'),
		'placement node'
	);
	const duplicate = { ...node, id: 'second-placement' };
	const publish = required(
		explicit.edges.find(({ from }) => from.node === node.id),
		'placement wire'
	);
	const conflict = {
		...explicit,
		nodes: [...explicit.nodes, duplicate],
		edges: [
			...explicit.edges.filter((edge) => edge !== publish),
			{ id: 'duplicate-placement', from: publish.from, to: { ...publish.to, node: duplicate.id } },
			{ ...publish, from: { ...publish.from, node: duplicate.id } }
		]
	};
	expect(readArchitectureGraph(conflict, options)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: 'Duplicate placement of body m1'
	});
});

test('clearing placements keeps a live geometry source for a downstream consumer', () => {
	const { doc, options } = readExample();
	const placed = createBodyPlacementDoc(doc, [partial]);
	const consumer = {
		id: 'measure-fixture' as const,
		ports: { inputs: ['geometry'], outputs: ['faces'] },
		portSpecs: {
			inputs: [{ name: 'geometry', kind: 'body-geometry' }],
			outputs: [{ name: 'faces', kind: 'count' }]
		},
		run: ({ faces }) => ({ ok: true, value: faces.length })
	} satisfies Op<BodyModelGeometry, number, undefined>;
	const reset = createBodyPlacementDoc(
		{
			...placed,
			nodes: [...placed.nodes, { id: consumer.id, op: consumer.id }],
			edges: [
				...placed.edges,
				{
					id: 'measure-geometry',
					from: placed.outputs.geometry,
					to: { node: consumer.id, port: 'geometry' }
				}
			],
			outputs: {
				...placed.outputs,
				faceCount: { node: consumer.id, port: 'faces' },
				exportGeometry: placed.outputs.geometry
			}
		},
		[]
	);
	expect(reset.nodes.some(({ op }) => op === 'body-placement')).toBe(false);
	const operations = [...new Set(reset.nodes.map(({ op }) => op))]
		.filter((op) => op !== consumer.id)
		.map((op) => required(architecturePipelineRegistry.get(op), op));
	const evaluator = createGraphEvaluator(createOpRegistry([...operations, consumer]));
	const result = evaluator.evaluateGraph(reset, options);
	if (!result.ok) throw new RangeError(result.message);
	const geometry = result.value.outputs.exportGeometry as BodyModelGeometry;
	expect(result.value.outputs.faceCount).toBe(geometry.faces.length);
	expect(geometry.faces.length).toBeGreaterThan(0);
});
