import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type Op } from '../../core/dataflow';
import { bounds, measureOffsetDot, size, type Vec3 } from '../../core/geometry';
import { buildBoxPolyhedron } from '../../domain/city-volume';
import type { StructureSite } from '../architecture-structure';
import { required } from '../../core/invariant';
import {
	bodyPlacementDefaults,
	fitModuleBody,
	type BodyPlacementParameters,
	type ModuleBody
} from '../../domain/module-body';
import {
	architecturePipelineRegistry,
	createArchitectureGraphEvaluator,
	createBodyPlacementDoc,
	createEditedPlacementDoc,
	readBodyPlacementEdit,
	readArchitectureGraph,
	type BearResult,
	type BodyModelGeometry
} from './index';
import { connectionExample, pipelineExample } from './example';
import { createSpanSeat } from './span-supports';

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

test('parallel placements of m1 are rejected before either writer runs', () => {
	const { doc, options } = readExample();
	const placed = createBodyPlacementDoc(doc, [partial]);
	const first = required(
		placed.nodes.find(({ op }) => op === 'body-placement'),
		'placement'
	);
	const incoming = required(
		placed.edges.find(({ to }) => to.node === first.id),
		'state wire'
	);
	const second = { ...first, id: 'parallel-placement' };
	const fork = {
		...placed,
		nodes: [...placed.nodes, second],
		edges: [
			...placed.edges,
			{ ...incoming, id: second.id, to: { ...incoming.to, node: second.id } }
		],
		outputs: {
			...placed.outputs,
			firstState: { node: first.id, port: 'state' },
			secondState: { node: second.id, port: 'state' }
		}
	};
	const conflict = {
		code: 'invalid-parameters',
		nodeId: second.id,
		message: `Unordered body writers ${first.id} and ${second.id} for m1`
	};
	const evaluator = createArchitectureGraphEvaluator();
	expect(evaluator.evaluateGraph(fork, options)).toMatchObject({ ok: false, ...conflict });
	expect(evaluator.advanceGraph(fork, { stepLimit: 0, sliceSteps: 1 }, options)).toMatchObject({
		status: 'error',
		...conflict
	});
	const independent = {
		...fork,
		nodes: fork.nodes.map((entry) =>
			entry === second
				? { ...second, params: { ...identity, body: 'm2', version: 'body-model/1' } }
				: entry
		)
	};
	expect(evaluator.evaluateGraph(independent, options).ok).toBe(true);
});

test('editing a shared frame changes only the addressed body', () => {
	const { doc, options } = readExample();
	const frame = {
		frame: 'shared',
		parent: 'world',
		pivotM: [-7.5, -7.5, 0],
		offsetM: [0, 0, 0],
		yawRad: 0.1
	} as const;
	const before = createBodyPlacementDoc(
		doc,
		[
			{ ...identity, frame: frame.frame },
			{ ...identity, body: 'm2', frame: frame.frame }
		],
		[frame]
	);
	const after = createEditedPlacementDoc(
		before,
		'm1',
		{ frame: frame.frame },
		{
			...frame,
			yawRad: 0.15
		}
	);
	const readBodies = (input: typeof doc) => {
		const result = readArchitectureGraph(input, options);
		if (!result.ok) throw new Error(result.message);
		return result.value.outputs.bodies as readonly ModuleBody[];
	};
	expect(readBodies(after).find(({ id }) => id === 'm2')).toEqual(
		readBodies(before).find(({ id }) => id === 'm2')
	);
	expect(readBodies(after).find(({ id }) => id === 'm1')?.placement?.frame).not.toBe(frame.frame);
	expect(readBodyPlacementEdit(after, 'm1').frame?.yawRad).toBe(0.15);
});

test('publication rejects two occupied bodies placed into coincidence', () => {
	const { doc, options } = readExample();
	const placed = createBodyPlacementDoc(
		doc,
		[{ ...identity, body: 'm2', frame: 'lowered' }],
		[{ frame: 'lowered', parent: 'world', pivotM: [0, 0, 0], offsetM: [0, 0, -3], yawRad: 0 }]
	);
	expect(readArchitectureGraph(placed, options)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: expect.stringMatching(/m1.*m2/)
	});
});

test.each([
	['the free recess', [-5, 0, 0], { ok: true }],
	['a solid wing', [-10, 0, 0], { ok: false, message: 'Final bodies box and corner overlap' }]
] as const)('tests a posed box against %s of a concave body', (_, offsetM, expected) => {
	const { doc, options } = readExample();
	const plan = options.inputs.plan.value;
	if (plan.kind !== 'carrier') throw new RangeError('Expected a carrier fixture');
	const { site } = connectionExample();
	const at = (x: number, y: number) =>
		required(
			site.space.cells.find(({ level, faces }) => {
				const box = bounds(faces.flatMap(({ loop }) => loop));
				return level === 0 && box?.min[0] === x && box.min[1] === y;
			}),
			'ground bay'
		).id;
	const layout = new Map([
		[at(-10, -10), 'corner'],
		[at(-10, -5), 'corner'],
		[at(-5, -10), 'corner'],
		[at(0, -5), 'box']
	]);
	const placed = createBodyPlacementDoc(
		doc,
		[{ ...identity, body: 'box', frame: 'recess' }],
		[{ frame: 'recess', parent: 'world', pivotM: [0, 0, 0], offsetM, yawRad: 0 }]
	);
	expect(
		readArchitectureGraph(placed, {
			inputs: {
				...options.inputs,
				plan: {
					revision: 'holding',
					value: {
						...plan,
						parcelsByPlanCell: new Map(plan.grid.cells.map(({ id }) => [id, ['fixture']]))
					}
				},
				occupancy: { revision: 'corner', value: layout }
			}
		})
	).toMatchObject(expected);
});

test('frame evaluates a physically fitted body through the bearing graph', () => {
	const { doc, options } = readExample();
	const frame = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'bear' ? { ...node, params: { system: 'frame' } } : node
		)
	};
	expect(readArchitectureGraph(createBodyPlacementDoc(frame, [identity]), options).ok).toBe(true);
	const fitted = readArchitectureGraph(createBodyPlacementDoc(frame, [partial]), options);
	if (!fitted.ok) throw new RangeError(fitted.message);
	expect(fitted.value.outputs.loads).toContainEqual({
		joint: 'body/m1',
		forceKN: expect.any(Number)
	});
});

function placementFixture() {
	const { evaluation } = readExample();
	const { structureSite: site } = evaluation.nodes['occupied-site'] as {
		structureSite: StructureSite;
	};
	const place = required(architecturePipelineRegistry.get('placed-site'), 'placed-site');
	const bear = required(architecturePipelineRegistry.get('bear'), 'bear');
	return { site, place, bear };
}

function obstacle(body: string, seatM: Vec3, cell: string) {
	const [x, y, z] = seatM;
	const radius = 0.1;
	const footM: Vec3 = [x, y, z - radius];
	const material = {
		body,
		facesM: buildBoxPolyhedron([x - radius, y - radius, z - radius], [x + radius, y + radius, z])
	};
	const seat = createSpanSeat(body, 'seat', cell, seatM);
	const bearing = createSpanSeat(body, 'foot', cell, footM);
	return {
		span: {
			owner: body,
			link: {
				id: body,
				role: 'deck',
				ends: [
					{ module: body, socket: 'seat' },
					{ module: body, socket: 'foot' }
				],
				contactsM: [seatM, footM]
			},
			axis: [1, 0],
			material: [material],
			supports: []
		} as const,
		support: {
			id: body,
			owner: body,
			seat,
			bearing,
			material,
			contacts: [seatM, footM],
			patchM: material.facesM[0],
			ground: false
		} as const
	};
}

test.each(['span', 'support'] as const)(
	'publication tests a fitted body against %s material',
	(kind) => {
		const { site, place } = placementFixture();
		const [first, ...others] = site.bodies;
		const fitted = fitModuleBody(first, partial);
		const { min, max } = required(
			bounds(fitted.patches.flatMap(({ inset }) => inset)),
			'body extent'
		);
		const [x, y, z] = min.map((value, i) => (value + max[i]) / 2);
		const { span, support } = obstacle(kind, [x, y, z], fitted.cells[0]);
		const state = {
			bodies: [fitted, ...others],
			placed: [fitted.id],
			...(kind === 'span' ? { spans: [span] } : { supports: [support] })
		};
		const result = place.run({ site, state });
		expect(result.ok ? 'accepted' : result.message).toBe(`Final bodies m1 and ${kind} overlap`);
	}
);

test('frame rejects added span material crossing a lattice member', () => {
	const { site, place, bear } = placementFixture();
	const base = bear.run({ site, connections: [] }, { system: 'frame' });
	if (!base.ok) throw new Error(base.message);
	const member = required(
		base.value.graph.members.find(({ role }) => role === 'column'),
		'frame column'
	);
	const [a, b] = [member.from, member.to].map(
		(id) =>
			required(
				base.value.graph.joints.find((joint) => joint.id === id),
				'frame joint'
			).position
	);
	const middle: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
	const { span } = obstacle('span', middle, site.bodies[0].cells[0]);
	const published = place.run({ site, state: { bodies: site.bodies, placed: [], spans: [span] } });
	if (!published.ok) throw new Error(published.message);
	const input = { site: published.value.structureSite, connections: [] };
	expect(bear.run(input, { system: 'stack' }).ok).toBe(true);
	const result = bear.run(input, { system: 'frame' });
	expect(result.ok ? 'accepted' : result.message).toBe(
		`Final body span overlaps frame member ${member.id}`
	);
});

test('a founded body with half Z fill seats its physical floor and port at the datum', () => {
	const { doc, options } = readExample();
	const placed = createBodyPlacementDoc(doc, [{ ...identity, fill: [1, 1, 0.5] }]);
	const result = readArchitectureGraph(placed, options);
	if (!result.ok) throw new RangeError(result.message);
	const [body] = result.value.outputs.bodies as readonly ModuleBody[];
	const floor = required(
		body.ports.find(({ role }) => role.facing === 'floor'),
		'floor port'
	);
	const patch = required(
		body.patches.find(({ id }) => id === floor.socket),
		'floor patch'
	);
	expect(floor.frame.origin[2]).toBeCloseTo(0);
	expect(patch.inset.every(([, , z]) => Math.abs(z) < 1e-8)).toBe(true);
});

test('full-height lateral fill preserves the stock Stack rest above its fitted body', () => {
	const { doc, options } = readExample();
	const placed = createBodyPlacementDoc(doc, [{ ...identity, fill: [0.8, 0.8, 1] }]);
	const result = readArchitectureGraph(placed, options);
	if (!result.ok) throw new RangeError(result.message);
	const { graph } = result.value.nodes.bear as BearResult;
	const [body] = result.value.outputs.bodies as readonly ModuleBody[];
	expect(Math.min(...body.patches.flatMap(({ inset }) => inset.map(([, , z]) => z)))).toBe(0);
	expect(
		graph.members.some(
			({ from, to }) => [from, to].includes('body/m2') && [from, to].includes('body/m1')
		)
	).toBe(true);
});
