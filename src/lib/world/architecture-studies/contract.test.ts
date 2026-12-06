import { expect, test } from 'bun:test';
import {
	architecturePipelineRegistry,
	bodyPlacementOp,
	bodySpanOp,
	definePortOp,
	type BodyState
} from '../architecture-graph';
import type { GraphDoc } from '../../core/dataflow';
import { Random } from '../../core/random';
import { bodyPlacementDefaults, type BodyPlacementParameters } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import { encodeKey } from '../../core/ref';
import {
	architectureStudyRegistry,
	createArchitectureStudyEvaluator,
	createEditedStudyPlacementDoc,
	createExample,
	createSite,
	studySizing,
	readPierceStudy,
	readSinkStudy,
	readFrameStudy,
	readShellStudy,
	readSpanStudy
} from './index';

test.each([
	['shell-ensemble', readShellStudy(19).doc, 19, { rimM: 1 }],
	['span-ensemble', readSpanStudy(42).doc, 42, { mode: 'stair' }]
] as const)(
	'%s keeps the same choices across cold, edited and resumed runs',
	(id, doc, seed, edit) => {
		const options = { seed, inputs: { placed: { value: [], revision: 'empty' } } };
		const edited: GraphDoc = {
			...doc,
			nodes: doc.nodes.map((node) => {
				if (node.id !== id) return node;
				const params = node.params as { choices: object };
				return { ...node, params: { ...params, choices: { ...params.choices, ...edit } } };
			})
		};
		const warm = createArchitectureStudyEvaluator();
		const initial = warm.evaluateGraph(doc, options);
		const changed = warm.evaluateGraph(edited, options);
		const cold = createArchitectureStudyEvaluator().evaluateGraph(edited, options);
		if (!initial.ok || !changed.ok || !cold.ok) throw new Error('Expected each study to resolve');
		expect(changed.value.nodes[id]).not.toEqual(initial.value.nodes[id]);
		expect(changed.value.nodes[id]).toEqual(cold.value.nodes[id]);
		expect(changed.value.outputs.geometry).toEqual(cold.value.outputs.geometry);
		if (id === 'span-ensemble')
			expect(changed.value.nodes['select-span-ports']).toEqual(
				cold.value.nodes['select-span-ports']
			);

		const first = createArchitectureStudyEvaluator().advanceGraph(
			edited,
			{ stepLimit: 100, sliceSteps: 1 },
			options
		);
		if (first.status !== 'paused') throw new Error('Expected a checkpoint after the recipe');
		const resume = createArchitectureStudyEvaluator().advanceGraph(
			edited,
			{ stepLimit: 100, sliceSteps: 100 },
			options,
			JSON.parse(JSON.stringify(first.continuation))
		);
		if (resume.status !== 'complete')
			throw new Error(resume.status === 'error' ? resume.message : resume.status);
		expect(resume.output.nodes[id]).toEqual(cold.value.nodes[id]);
		expect(resume.output.outputs.geometry).toEqual(cold.value.outputs.geometry);
		if (id === 'span-ensemble')
			expect(resume.output.nodes['select-span-ports']).toEqual(
				cold.value.nodes['select-span-ports']
			);
	}
);

test('pierce assigns marked guest IDs and draws once per eligible rule candidate before applying the cap', () => {
	const recipe = architectureStudyRegistry.get('pierce-ensemble');
	if (!recipe) throw new Error('Expected a registered pierce recipe');
	const seed = 4;
	const root = Random.create({ seed });
	const selections: string[] = [];
	const lock = { core: 'group', facets: 6, yawDeg: 8, protrusion: 0.3 } as const;
	const context = {
		runKey: { nodeId: recipe.id, generatorVersion: recipe.version, inputRevision: '', seed },
		deriveRandom(address: string) {
			const [, field, subject] = JSON.parse(address) as [string, string, string];
			if (field === 'pierce selection') selections.push(subject);
			expect(['core', 'facet count', 'frame yaw', 'protrusion']).not.toContain(field);
			return root.derive(encodeKey([recipe.id, address]));
		}
	};
	const params = { version: 'body-model/1', configRevision: recipe.configRevision, choices: lock };
	expect(recipe.runWithContext(undefined, params, context).ok).toBe(true);
	expect(selections.length).toBeGreaterThan(1);
	expect(new Set(selections).size).toBe(selections.length);
	expect(selections).toEqual(selections.toSorted());
	const marked = readPierceStudy(seed, { ...lock, selection: 'marked', marked: ['guest-1'] });
	expect(marked.guests.filter(({ pierces }) => pierces).map(({ id }) => id)).toEqual(['guest-1']);
});

test('plan, showcase and preset run together without route bindings', () => {
	const parameters = { version: 'body-model/1' };
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'plan', op: 'study-site', params: { ...parameters, grid: 'square' } },
			{ id: 'address', op: 'address-space', params: { lattice: 'box', sizing: studySizing } },
			{ id: 'site', op: 'identify-study-site', params: { ...parameters, lattice: 'box' } },
			{ id: 'showcase', op: 'carrier-showcase', params: parameters },
			{ id: 'preset', op: 'study-preset', params: parameters }
		],
		edges: [
			{
				id: 'plan-address',
				from: { node: 'plan', port: 'plan' },
				to: { node: 'address', port: 'plan' }
			},
			{ id: 'plan-site', from: { node: 'plan', port: 'plan' }, to: { node: 'site', port: 'plan' } },
			{
				id: 'address-site',
				from: { node: 'address', port: 'site' },
				to: { node: 'site', port: 'site' }
			},
			{
				id: 'site-showcase',
				from: { node: 'site', port: 'site' },
				to: { node: 'showcase', port: 'site' }
			},
			{
				id: 'site-preset',
				from: { node: 'site', port: 'site' },
				to: { node: 'preset', port: 'site' }
			},
			{
				id: 'showcase-preset',
				from: { node: 'showcase', port: 'occupancy' },
				to: { node: 'preset', port: 'showcase' }
			}
		],
		outputs: { state: { node: 'preset', port: 'state' } }
	};
	const result = createArchitectureStudyEvaluator().evaluateGraph(doc);
	if (!result.ok) throw new Error(result.message);
	const preset = createExample(createSite('square', 'box'));
	expect(preset.occupancy.size).toBeGreaterThan(0);
	expect(result.value.outputs.state).toEqual(preset);
});

test('each raised gangway seat publishes a physical part and a supported load', () => {
	const { geometry, bearing, gravity } = readFrameStudy(0, { rule: 'individual' });
	const seats = geometry.gangwayEndBearings ?? [];
	expect(seats.length).toBeGreaterThan(0);
	for (const { id, shape } of seats) {
		expect(shape.kind).toBe('prism');
		if (shape.kind !== 'prism') throw new Error('Expected bearing prism');
		expect(bearing.graph.joints.find((joint) => joint.id === `${id}/seat`)?.position[2]).toBe(
			shape.top
		);
		expect(bearing.loads.some(({ joint }) => joint === `${id}/seat`)).toBe(true);
		expect(gravity.unsupported).not.toContain(`${id}/seat`);
	}
});

test('the study registry adds only the fourteen fixtures and preserves the library operation identities', () => {
	const library = new Set<string>(architecturePipelineRegistry.ids);
	const fixtures = architectureStudyRegistry.ids.filter((id) => !library.has(id));
	expect(fixtures).toEqual([
		'study-site',
		'identify-study-site',
		'study-preset',
		'carrier-showcase',
		'random-house',
		'ensemble-frames',
		'sink-house',
		'span-ensemble',
		'shell-ensemble',
		'pierce-ensemble',
		'select-span-ports',
		'place-study-bodies',
		'insert-study-guests',
		'gangway-end-bearings'
	]);
	for (const id of library)
		expect(architectureStudyRegistry.get(id)).toBe(architecturePipelineRegistry.get(id));
});

function digest(value: unknown) {
	return new Bun.CryptoHasher('sha256').update(JSON.stringify(value)).digest('hex');
}

// Choices and geometry from fb0a4d12, except for span cut provenance and endpoint evidence.
// Fingerprints and checkpoints track the current operation versions and serialized seating.
// Span reach and wall bearings advance span-ensemble to version 5 and body-span to version 7.
test.each([
	{
		id: 'ensemble-frames',
		fingerprint: '00dee095edeed49951f87f0fcdb726c06e972f659a843ad98bda7a8e7a500f8a',
		checkpoint: 'abd56d53aee6ed078f688bb0236f613542fff4a6920eabd239a3948e493efe6a',
		choices: 'c11889d596b2feb2f7c8db901cb0ca8b01c7e9c7e2fcd425b4229d1a5fe43dc5',
		geometry: '7948b3ef9f9d7bd50f7b082fc77eff2e4a1b178a88deccd5783e0ee29fad6bec',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		fingerprint: 'f9b64a4c2733df6b157ad3d80eafb5686e01efc6467ee9e283e04da5f3e24457',
		checkpoint: 'aca0f52bce4601ea69f6d2a439aee940b83a9151f9009a63e14ebaa680e1d2d3',
		choices: 'fcb01ac4e04e52682a4e6be121a221c6b90ae0744bf470d0e546f3549e55649f',
		geometry: 'efc7018c13c507c20b885087ef8abcc9864dd24fbe96705e97c4d3509d581bd3',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		fingerprint: '3b792c429c75a1afbe29900cecc799db1fe315d163ba7ea7951170d8e3f4e233',
		checkpoint: '48baf4319a136c63f25813f27dfcf5ebe8c2dc385295bf8fcb2158c69228b260',
		choices: '19c3e0fb21ce2adfeac3f2dce3f06a408ddad415b282e87c453caeb892488596',
		geometry: '48509f64482490e2a7fc0cd0f7b08fb912a116a5d881d347dc5ac49b50395073',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		fingerprint: 'a7b7a3e5796aeddabc6a5f5e1ce71d4d77c22acf0dc66dc28f096f4e797f9afd',
		checkpoint: '5d83d50a41cb437f9891c912ed3b44ecfa8ac98fa9ec4680dc55cf54438802f3',
		choices: '6ab9261920e176d355fddf060ac9d9eb3cc56d76b0508e7bef4c0bf5ac2eed80',
		geometry: 'b15a7ebfac3083669aaa54055dc3a16cdb70cb007afaa1f888db4f0b97a34a9d',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		fingerprint: '6358382d3e9386985f8deb67efe4e4b44a39f4eecf6d05de6eff622869340069',
		checkpoint: '1adc00bb83a6b63dc15db6d2c54ef63b764dc5d4a1637a7c926ed0114d4242c6',
		choices: '3a1a8de5b2ffa9fd5c803414c4b9a9afdf578fac0a41a504b25a4142ce245dbe',
		geometry: '6b48be7ee20817991b4e4dc6ddf13df3dcb4e8a589b12680694682e113b3923f',
		seed: 4,
		run: () => readPierceStudy(4)
	}
])('$id retains its fingerprint, RNG checkpoint, choices and geometry', (baseline) => {
	const { doc, inputs } = baseline.run();
	const options = { seed: baseline.seed, inputs };
	const first = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 1 },
		options
	);
	if (first.status !== 'paused') throw new Error('Expected the serialized recipe checkpoint');
	expect(first.continuation.fingerprint).toBe(baseline.fingerprint);
	expect(digest(first.continuation)).toBe(baseline.checkpoint);
	const resumed = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 100 },
		options,
		JSON.parse(JSON.stringify(first.continuation))
	);
	if (resumed.status !== 'complete') throw new Error('Expected the resumed study to complete');
	const recipe = resumed.output.nodes[baseline.id] as { choices: unknown };
	expect(digest(recipe.choices)).toBe(baseline.choices);
	expect(digest(resumed.output.outputs.geometry)).toBe(baseline.geometry);
});

test.each([
	['span-ensemble', 'layout'],
	['random-house', 'house']
])('%s rejects an obsolete config revision at its node', (op, port) => {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'saved',
				op,
				params: { version: 'body-model/1', configRevision: 'superseded', choices: {} }
			}
		],
		edges: [],
		outputs: { result: { node: 'saved', port } }
	};
	expect(createArchitectureStudyEvaluator().evaluateGraph(doc, { seed: 1 })).toMatchObject({
		ok: false,
		code: 'config-revision-mismatch',
		nodeId: 'saved'
	});
});

test('seed 1 publishes both span cuts and reserves their sockets from suggestions', () => {
	const study = readSpanStudy(1, { mode: 'deck' });
	const doc = {
		...study.doc,
		nodes: study.doc.nodes.map((node) =>
			node.id === 'connect' ? { ...node, params: { suggestions: true } } : node
		)
	};
	const result = createArchitectureStudyEvaluator().evaluateGraph(doc, {
		seed: 1,
		inputs: study.inputs
	});
	if (!result.ok) throw new Error(result.message);
	const geometry = result.value.outputs.geometry as typeof study.geometry;
	const span = geometry.links.find(({ role }) => role === 'deck');
	if (!span) throw new Error('Expected the deck');
	const bodies = result.value.outputs.bodies as typeof study.bodies;
	const connections = (result.value.nodes.connect as { connections: typeof study.connections })
		.connections;
	const { structureSite } = result.value.nodes['placed-site'] as { structureSite: StructureSite };
	expect(structureSite.bodies).toEqual(bodies);
	for (const source of span.ends) {
		const body = bodies.find(({ id }) => id === source.module);
		if (!body) throw new Error('Expected a span host');
		expect(body.carved).toBe(true);
		const wall = geometry.faces.find(
			({ source: face, holesM }) =>
				face.body === source.module && face.face === source.socket && holesM.length > 0
		);
		if (!wall) throw new Error('Expected the span wall with an opening');
		expect(body.patches).toContainEqual(
			expect.objectContaining({
				id: wall.id.face,
				holes: wall.holesM
			})
		);
		expect(definePortOp.run({ body, socket: wall.id.face })).toMatchObject({
			ok: false,
			code: 'invalid-port'
		});
		expect(definePortOp.run({ body, socket: source.socket })).toMatchObject({
			ok: false,
			code: 'invalid-port'
		});
		expect(geometry.cutPorts).toContainEqual(expect.objectContaining({ source, cut: 'body-span' }));
		expect(connections.flatMap(({ spec }) => spec.ends)).not.toContainEqual(source);
	}
	const state = result.value.nodes['body-span'] as BodyState;
	const { structureSite: site } = result.value.nodes['occupied-site'] as {
		structureSite: StructureSite;
	};
	const params = { version: 'body-model/1', mode: 'deck', ends: span.ends } as const;
	expect(bodySpanOp.run({ state, site }, params)).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: 'Duplicate span'
	});
	expect(
		bodyPlacementOp.run(state, {
			...bodyPlacementDefaults,
			body: span.ends[0].module,
			version: 'body-model/1'
		})
	).toMatchObject({ ok: false, code: 'invalid-parameters' });
});

test('recipe-authored seating replays through explicit placement operations', () => {
	const study = readSinkStudy(9, {});
	const run = createArchitectureStudyEvaluator().evaluateGraph(study.doc, {
		seed: 9,
		inputs: study.inputs
	});
	if (!run.ok) throw new Error(run.message);
	let state = run.value.nodes['body-state'] as BodyState;
	const placements = JSON.parse(
		JSON.stringify(study.layout.placements)
	) as BodyPlacementParameters[];
	expect(placements.every(({ seating }) => seating === 'centered')).toBe(true);
	for (const params of placements) {
		const result = bodyPlacementOp.run(state, { ...params, version: 'body-model/1' });
		if (!result.ok) throw new Error(result.message);
		state = result.value;
	}
	expect(state.bodies).toEqual((run.value.nodes['place-study-bodies'] as BodyState).bodies);
});

test('a saved Frame placement edit without seating puts the fitted floor at grade', () => {
	const seed = 3;
	const { doc, inputs, layout } = readFrameStudy(seed, { rule: 'individual' });
	const { body } = layout.placements[0];
	const edited = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'place-study-bodies'
				? { ...node, params: { placements: [{ body, fill: [1, 1, 0.5] }] } }
				: node
		)
	};
	const evaluated = createArchitectureStudyEvaluator().evaluateGraph(edited, { seed, inputs });
	if (!evaluated.ok) throw new Error(evaluated.message);
	const placed = (evaluated.value.outputs.bodies as BodyState['bodies']).find(
		({ id }) => id === body
	);
	expect(
		Math.min(...(placed?.patches ?? []).flatMap(({ inset }) => inset.map((point) => point[2])))
	).toBe(0);
});

test('a horizontal edit preserves explicitly centered seating', () => {
	const { doc, layout } = readFrameStudy(3, { rule: 'individual' });
	const { body } = layout.placements[0];
	const centered = createEditedStudyPlacementDoc(doc, body, { seating: 'centered' });
	const edited = createEditedStudyPlacementDoc(centered, body, { fill: [0.9, 1, 1] });
	expect(edited.nodes.find(({ op }) => op === 'place-study-bodies')?.params).toMatchObject({
		placements: [{ body, seating: 'centered', fill: [0.9, 1, 1] }]
	});
});

test('a blocked span publishes only one rejection for the same endpoints', () => {
	const seed = 1;
	const study = readSpanStudy(seed, { blocked: true });
	const result = createArchitectureStudyEvaluator().evaluateGraph(study.doc, {
		seed,
		inputs: study.inputs
	});
	if (!result.ok || !study.selectedSpan) throw new Error('Expected the blocked span');
	const state = result.value.nodes['body-span'] as BodyState;
	const { structureSite: site } = result.value.nodes['occupied-site'] as {
		structureSite: StructureSite;
	};
	expect(state.spanRejections).toHaveLength(1);
	expect(
		bodySpanOp.run({ state, site }, { ...study.selectedSpan, version: 'body-model/1' })
	).toMatchObject({
		ok: false,
		code: 'invalid-parameters',
		message: 'Duplicate span'
	});
	expect(state.spanRejections).toHaveLength(1);
});
