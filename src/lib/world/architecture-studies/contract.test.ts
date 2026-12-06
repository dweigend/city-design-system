import { expect, test } from 'bun:test';
import {
	architecturePipelineRegistry,
	bodyPlacementOp,
	bodySpanOp,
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
test.each([
	{
		id: 'ensemble-frames',
		fingerprint: '2665639dd4560668314cdcab28a8131a1a26f61affd7a3873439af646efea9c0',
		checkpoint: '0e7c019ddab5b0e968750a5ff3efb4102ce44b5042dd0ec2898c4748aa3dcc8d',
		choices: 'c11889d596b2feb2f7c8db901cb0ca8b01c7e9c7e2fcd425b4229d1a5fe43dc5',
		geometry: '7948b3ef9f9d7bd50f7b082fc77eff2e4a1b178a88deccd5783e0ee29fad6bec',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		fingerprint: '6c4b2054393104ec8e05bf2be888892001ee87c9f7ca9ed466f4e090f65963e9',
		checkpoint: '5e2eaceb962b0a2f646e9ddef92627c3dac9c62b3ce27ec850e9659915ed3be3',
		choices: 'fcb01ac4e04e52682a4e6be121a221c6b90ae0744bf470d0e546f3549e55649f',
		geometry: 'efc7018c13c507c20b885087ef8abcc9864dd24fbe96705e97c4d3509d581bd3',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		fingerprint: 'da47e1ca2ff7ce9ad0e4a345a6c4d290fcec7bf85ab1abe9958a46967bd6e33e',
		checkpoint: '1b5b5c03b674194b8efff952df09f2629abc147d4e23f991b57f12a8f121951b',
		choices: '19c3e0fb21ce2adfeac3f2dce3f06a408ddad415b282e87c453caeb892488596',
		geometry: '48509f64482490e2a7fc0cd0f7b08fb912a116a5d881d347dc5ac49b50395073',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		fingerprint: '44b345d8d4ab7d1c4b1b9de1a36c001c927a0644358ac637d2c5dd78086310d2',
		checkpoint: 'ef0915e7f461228cd8965df4ed6685ccc54915c6e983f02ab261f539387e6526',
		choices: '6ab9261920e176d355fddf060ac9d9eb3cc56d76b0508e7bef4c0bf5ac2eed80',
		geometry: 'b15a7ebfac3083669aaa54055dc3a16cdb70cb007afaa1f888db4f0b97a34a9d',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		fingerprint: '52a1d2bd51ad5dca3ce89c89220202597dcee3e2e0bf48f1e48f879cd22dbee0',
		checkpoint: 'b4e9f087e01033943c957bdc59594a403dd79e3040181079f9a940e095a95267',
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
	for (const source of span.ends) {
		expect(bodies.find(({ id }) => id === source.module)?.carved).toBe(true);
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
