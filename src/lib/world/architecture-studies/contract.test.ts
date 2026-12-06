import { expect, test } from 'bun:test';
import { architecturePipelineRegistry } from '../architecture-graph';
import type { GraphDoc } from '../../core/dataflow';
import { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';
import {
	architectureStudyRegistry,
	architectureStudyRecipes,
	createArchitectureStudyEvaluator,
	createExample,
	createSite,
	studySizing,
	readPierceStudy,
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

test('the study registry adds only the seventeen fixtures and preserves the library operation identities', () => {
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
		'gangway-end-bearings',
		'tectonic-house',
		'subsurface-study-plan',
		'subsurface-study-cells'
	]);
	for (const id of library)
		expect(architectureStudyRegistry.get(id)).toBe(architecturePipelineRegistry.get(id));
});

test('the integrated subsurface study is registered as one executable graph', () => {
	const doc = architectureStudyRecipes['subsurface-organic']();
	expect(doc.nodes).toHaveLength(16);
	const result = createArchitectureStudyEvaluator().evaluateGraph(doc, { seed: 35 });
	if (!result.ok) throw new Error(`${result.nodeId}: ${result.message}`);
	expect(Object.keys(result.value.outputs)).toContain('roots');
	expect(Object.keys(result.value.outputs)).toContain('passports');
});
