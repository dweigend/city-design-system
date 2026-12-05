import { expect, test } from 'bun:test';
import { architecturePipelineRegistry } from '../architecture-graph';
import type { GraphDoc } from '../../core/dataflow';
import { Random } from '../../core/random';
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

// Fixed study results recorded on fb0a4d12 before the registry split.
test.each([
	{
		id: 'ensemble-frames',
		fingerprint: '23bf346477672b6e8c8dca72d56753e8989617ed73603c3dc5b63ba41696abae',
		checkpoint: 'f751c38f9a3fd082d10a963a2dd75589e1831a2d772e510cb46bd9b94f8ca24f',
		choices: 'c11889d596b2feb2f7c8db901cb0ca8b01c7e9c7e2fcd425b4229d1a5fe43dc5',
		geometry: '7948b3ef9f9d7bd50f7b082fc77eff2e4a1b178a88deccd5783e0ee29fad6bec',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		fingerprint: 'ad95e283b07be65d0f40ed9d8676846c198b2771ee3e2261398922279f14140b',
		checkpoint: 'c4470549e37fd164093de90461ba4c23541391472cb1f080361291c86e000721',
		choices: 'fcb01ac4e04e52682a4e6be121a221c6b90ae0744bf470d0e546f3549e55649f',
		geometry: 'efc7018c13c507c20b885087ef8abcc9864dd24fbe96705e97c4d3509d581bd3',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		fingerprint: 'da0e6fabb708a3c570ed381185a8e3bbcca1844fadca328eade4f23b70e47b5c',
		checkpoint: '9de942f7ebc8e8ad0be5ec8c10d9e86d6cc39c17a5f9ac3de5231633ee09c2dd',
		choices: '19c3e0fb21ce2adfeac3f2dce3f06a408ddad415b282e87c453caeb892488596',
		geometry: 'e5056211d0372e902cc5b496ae69106e0b1ce007aae0b22bd17e0162b064b708',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		fingerprint: 'ed512a6bc39e83dda7b1192e83887e482895ee3a644f6e1f1615ea79bd0992f7',
		checkpoint: '5cedf49deec23b07c1103c87e453d84da5ec5c4ef647e7d5083a59eefe3ebb5c',
		choices: '6ab9261920e176d355fddf060ac9d9eb3cc56d76b0508e7bef4c0bf5ac2eed80',
		geometry: 'b15a7ebfac3083669aaa54055dc3a16cdb70cb007afaa1f888db4f0b97a34a9d',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		fingerprint: 'c476dd938a7b460351131aff2eb680c0e9db1a792c73441f6aad62d68e207fba',
		checkpoint: '493a813f6316dae26f40c69b19e247d805c7747a1b42d191913f4fecc9ea2fd1',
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
