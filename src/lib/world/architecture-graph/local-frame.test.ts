import { expect, test } from 'bun:test';
import { measureOffsetDot, type Vec3 } from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { required } from '../../core/invariant';
import {
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type ModuleBody
} from '../../domain/module-body';
import {
	createArchitectureGraphEvaluator,
	createBodyPlacementDoc,
	readArchitectureGraph
} from './index';
import { pipelineExample } from './example';

const pose: BodyFrameParameters = {
	frame: 'story',
	parent: 'world',
	pivotM: [2, 1, 0],
	offsetM: [0, 0, 0],
	yawRad: 0
};
const placement = { ...bodyPlacementDefaults, body: 'm1', frame: pose.frame };

// These pose fixtures exercise rotations and translations across one holding.
function sharedHoldingExample() {
	const { doc, options, evaluation } = pipelineExample();
	const plan = options.inputs.plan.value;
	if (plan.kind !== 'carrier') throw new RangeError('Expected a carrier fixture');
	const revisedPlan = {
		revision: 'shared-holding',
		value: {
			...plan,
			parcelsByPlanCell: new Map(plan.grid.cells.map(({ id }) => [id, ['fixture']]))
		}
	};
	return { doc, options: { inputs: { ...options.inputs, plan: revisedPlan } }, evaluation };
}

test('a named zero-yaw zero-offset frame leaves physical output identical', () => {
	const { doc, options, evaluation } = sharedHoldingExample();
	if (!evaluation.ok) throw new RangeError(evaluation.message);
	const explicit = createBodyPlacementDoc(doc, [placement], [pose]);
	const result = readArchitectureGraph(explicit, options);
	if (!result.ok) throw new RangeError(result.message);
	const legacy = evaluation.value.nodes['occupied-site'] as {
		structureSite: { bodies: readonly ModuleBody[] };
	};
	expect(result.value.outputs.bodies).toStrictEqual(legacy.structureSite.bodies);
	for (const key of ['occupancy', 'connections', 'layout', 'loads', 'foundations', 'gravity'])
		expect(result.value.outputs[key]).toStrictEqual(evaluation.value.outputs[key]);
	expect(createBodyPlacementDoc(explicit, [])).toStrictEqual(doc);
});

test('a child storey transforms its bays, port origin and basis in parent order', () => {
	const { doc, options, evaluation } = sharedHoldingExample();
	if (!evaluation.ok) throw new RangeError(evaluation.message);
	const legacy = evaluation.value.nodes['occupied-site'] as {
		structureSite: { bodies: readonly ModuleBody[] };
	};
	const before = required(
		legacy.structureSite.bodies.find(({ id }) => id === placement.body),
		'legacy body'
	);
	const parent: BodyFrameParameters = {
		frame: 'volume',
		parent: 'world',
		pivotM: [0, 0, 0],
		offsetM: [10, 0, 3],
		yawRad: Math.PI / 2
	};
	const child: BodyFrameParameters = {
		...pose,
		parent: parent.frame,
		offsetM: [1, 0, 2],
		yawRad: -Math.PI / 2
	};
	const graph = createBodyPlacementDoc(doc, [placement], [child, parent]);
	const result = readArchitectureGraph(graph, options);
	if (!result.ok) throw new RangeError(result.message);
	const after = required(
		(result.value.outputs.bodies as readonly ModuleBody[]).find(({ id }) => id === placement.body),
		'placed body'
	);
	const expected = ([x, y, z]: Vec3): Vec3 => [x + 7, y + 2, z + 5];
	expect(after.cells).toEqual(before.cells);
	expect(after.patches.map(({ id, loop }) => [id, loop])).toEqual(
		before.patches.map(({ id, loop }) => [id, loop])
	);
	for (const [index, port] of after.ports.entries()) {
		const original = before.ports[index];
		expect(port.socket).toBe(original.socket);
		expect(port.aperture).toEqual(original.aperture);
		expected(original.frame.origin).forEach((value, axis) =>
			expect(port.frame.origin[axis]).toBeCloseTo(value)
		);
		expect(port.frame.normal).toEqual(original.frame.normal);
		const face = required(
			after.patches.find(({ id }) => id === port.socket),
			'face'
		);
		for (const point of port.aperture)
			expect(
				measureOffsetDot(face.normal, face.inset[0], readPortPoint(port.frame, point))
			).toBeCloseTo(0);
	}

	const evaluator = createArchitectureGraphEvaluator();
	const budget = { stepLimit: graph.nodes.length, sliceSteps: 1 };
	let run = evaluator.advanceGraph(graph, budget, options);
	while (run.status === 'paused')
		run = evaluator.advanceGraph(
			graph,
			budget,
			options,
			JSON.parse(JSON.stringify(run.continuation))
		);
	if (run.status !== 'complete') throw new RangeError(`Expected resumed result, got ${run.status}`);
	expect(run.output.outputs.geometry).toEqual(result.value.outputs.geometry);
});

test('a quarter turn rotates port normals and tangents without translating directions', () => {
	const { doc, options } = sharedHoldingExample();
	const baseline = readArchitectureGraph(createBodyPlacementDoc(doc, [placement], [pose]), options);
	const rotated = readArchitectureGraph(
		createBodyPlacementDoc(doc, [placement], [{ ...pose, yawRad: Math.PI / 2 }]),
		options
	);
	if (!baseline.ok || !rotated.ok) throw new RangeError('Expected both evaluations');
	const [before] = baseline.value.outputs.bodies as readonly ModuleBody[];
	const [after] = rotated.value.outputs.bodies as readonly ModuleBody[];
	const normal = ([x, y, z]: Vec3): Vec3 => [-y, x, z];
	for (const [index, port] of after.ports.entries()) {
		const original = before.ports[index];
		for (const key of ['normal', 'u', 'v'] as const)
			normal(original.frame[key]).forEach((value, axis) =>
				expect(port.frame[key][axis]).toBeCloseTo(value)
			);
		const face = required(
			after.patches.find(({ id }) => id === port.socket),
			'face'
		);
		for (const uv of port.aperture)
			expect(
				measureOffsetDot(face.normal, face.inset[0], readPortPoint(port.frame, uv))
			).toBeCloseTo(0);
	}
});

test('rejects cycle, missing parent, duplicate ID and reserved world definitions', () => {
	const { doc } = pipelineExample();
	expect(() =>
		createBodyPlacementDoc(
			doc,
			[placement],
			[
				{ ...pose, parent: 'volume' },
				{ ...pose, frame: 'volume', parent: pose.frame }
			]
		)
	).toThrow('cycle');
	expect(() => createBodyPlacementDoc(doc, [placement], [{ ...pose, parent: 'missing' }])).toThrow(
		'Unknown parent'
	);
	expect(() => createBodyPlacementDoc(doc, [placement], [pose, pose])).toThrow('Duplicate frame');
	expect(() => createBodyPlacementDoc(doc, [placement], [{ ...pose, frame: 'world' }])).toThrow(
		'Duplicate frame'
	);
});

test('stack bearings follow a moved floor and reject a collar whose roof is no longer below it', () => {
	const { doc, options } = sharedHoldingExample();
	const upper = { ...placement, body: 'm2' };
	const evaluate = (offsetM: Vec3) => {
		const result = readArchitectureGraph(
			createBodyPlacementDoc(
				doc,
				[upper],
				[
					{
						...pose,
						pivotM: [-7.5, -7.5, 3],
						offsetM,
						yawRad: Math.PI / 12
					}
				]
			),
			options
		);
		if (!result.ok) throw new RangeError(result.message);
		return result.value.outputs;
	};
	const seated = evaluate([0.3, 0.1, 0]);
	const displaced = evaluate([10, 0, 0]);
	expect(seated.gravity).toMatchObject({ balanced: true, unsupported: [] });
	expect(displaced.gravity).toMatchObject({ unsupported: ['body/m2'] });
	expect(displaced.connections).toEqual([]);
	const lifted = evaluate([0, 0, 3]);
	expect(lifted.gravity).toMatchObject({ unsupported: ['body/m2'] });
	expect(lifted.connections).toEqual([]);
});

test('identity frames on fitted bodies retain the legacy world placement and bearing output', () => {
	const { doc, options } = sharedHoldingExample();
	const fitted = { ...placement, setbackM: 0.1, fill: [0.8, 0.8, 0.9] } as const;
	const named = readArchitectureGraph(createBodyPlacementDoc(doc, [fitted], [pose]), options);
	const world = readArchitectureGraph(
		createBodyPlacementDoc(doc, [{ ...fitted, frame: 'world' }]),
		options
	);
	if (!named.ok || !world.ok) throw new RangeError('Expected both evaluations');
	for (const key of ['bodies', 'connections', 'layout', 'foundations', 'gravity'])
		expect(named.value.outputs[key]).toStrictEqual(world.value.outputs[key]);
});
