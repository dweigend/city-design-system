import { expect, test } from 'bun:test';
import { architectureSlots, type architecturePipelineRegistry } from '../architecture-graph';
import { readModulePassport } from '../../domain/module-body';
import { readModuleVolumePassports } from '../subsurface-site';
import { readClearSegment } from '../../domain/subsurface';
import type { GraphContinuation, GraphDoc } from '../../core/dataflow';
import {
	readMaterialReserve,
	readVolumePassport,
	readVolumeStock
} from '../../domain/volume-passport';
import {
	architectureStudyRecipes,
	createArchitectureStudyEvaluator,
	readIntegratedSubsurfaceStudy
} from './index';

type Registry = typeof architecturePipelineRegistry;
type NodeOutput<Id extends Registry['ids'][number]> = Extract<
	NonNullable<ReturnType<Registry['get']>>,
	{ id: Id }
>;
type Value<Id extends Registry['ids'][number]> = Extract<
	ReturnType<NodeOutput<Id>['run']>,
	{ ok: true }
>['value'];

const options = { seed: 35 };

function expectFinalPassports(
	{ modules, passports, site }: Value<'digest-and-fruit'>,
	modelPassports: Value<'digest-and-fruit'>['passports'],
	culturalAddress: string
) {
	expect(modules?.volumes).toEqual(passports);
	expect(site?.passports).toEqual(passports);
	expect(modelPassports).toEqual(passports);
	for (const register of [passports, modules?.volumes, site?.passports, modelPassports]) {
		if (!register) throw new Error('Expected published volume register');
		const cultural = readVolumePassport(register, culturalAddress);
		if (!cultural) throw new Error('Expected retained cultural passport');
		expect(readVolumeStock(cultural)).toEqual([]);
		expect(readVolumePassport(register, 'new-garden-store')?.provenance.reclaimedFrom).toBe(
			cultural.address
		);
	}
}

test.each(['flat', 'slope', 'terrace'] as const)(
	'integrated %s study connects underground works, growth and material audit',
	(mode) => {
		const { result, model } = readIntegratedSubsurfaceStudy(options.seed, mode);
		if (!result.ok) throw new Error(`${result.nodeId}: ${result.message}`);
		if (!model) throw new Error('Expected subsurface study model');
		const { nodes, outputs } = result.value;
		const { site } = nodes['subsurface-site'] as Value<'subsurface-site'>;
		expect(site.terrain.mode).toBe(mode);
		expect(site.column.strata).toHaveLength(6);
		expect(site.section?.groundwater.length).toBeGreaterThan(0);
		expect(site.footings[0].kind).toBe('pile');
		expect(site.basements[0].waterproofing).toBe('required');
		expect(site.utilities[0].route.length).toBeGreaterThan(2);
		expect(site.parts.every(({ slot }) => architectureSlots.some((known) => known === slot))).toBe(
			true
		);
		const { cores, obstacles } = nodes['root-down'] as Value<'root-down'>;
		expect(cores[0].gravity.reactedKN).toBeCloseTo(65);
		expect(cores[0].gravity.status).toBe('routed');
		const { history } = nodes['volume-passport'] as Value<'volume-passport'>;
		const modules = outputs.modules as Value<'digest-and-fruit'>['modules'];
		expect(history.merges.map(({ orientation }) => orientation)).toEqual([
			'horizontal',
			'vertical'
		]);
		const module = { passport: modules };
		const [resolved] = readModuleVolumePassports(module, 'vacant-bay');
		expect(resolved.address).toBe('shared-volume');
		expect(resolved.cells).toHaveLength(3);
		expect(resolved.volumeM3).toBeCloseTo(225);
		expect(resolved.provenance.history).toEqual(
			expect.arrayContaining(['vacant-bay', 'vacant-wing', 'vacant-upper'])
		);
		expect(readModulePassport(module, 'vacant-bay')?.infrastructure?.ports[0].service).toBe(
			'water'
		);
		expect(history.renewed[0].provenance.reclaimedFrom).toBe(site.remains[0].address);
		const { ledger } = outputs as Value<'digest-and-fruit'>;
		expectFinalPassports(
			outputs as Value<'digest-and-fruit'>,
			model.site.passports,
			site.remains[0].address
		);
		expect(readMaterialReserve(ledger, 'masonry').materialM3).toBeGreaterThan(0);
		expect((nodes['divide-tissue'] as Value<'divide-tissue'>).cells).toHaveLength(4);
		const { sprouts } = nodes['sprout-spiral'] as Value<'sprout-spiral'>;
		expect(sprouts[1].angle - sprouts[0].angle).toBeCloseTo(sprouts[2].angle - sprouts[1].angle);
		expect((nodes['reach-for-light'] as Value<'reach-for-light'>).shoots).toHaveLength(1);
		expect((nodes['forage-network'] as Value<'forage-network'>).links).toHaveLength(1);
		const { plants } = nodes['branching-vegetation'] as Value<'branching-vegetation'>;
		expect(plants.map(({ graph }) => graph.archetype)).toEqual([
			'tree',
			'shrub',
			'ground-cover',
			'climber'
		]);
		for (const { graph, roots, clearance } of plants) {
			expect(roots.length).toBeGreaterThan(0);
			for (const {
				points: [a, mid, b],
				radius
			} of graph.branches.filter(({ role }) => role === 'root')) {
				expect(
					readClearSegment(a, mid, [...site.obstacles, ...obstacles], radius + clearance)
				).toBe(true);
				expect(
					readClearSegment(mid, b, [...site.obstacles, ...obstacles], radius + clearance)
				).toBe(true);
			}
		}
		const { patches } = nodes['surface-colonization'] as Value<'surface-colonization'>;
		expect(patches.map(({ kind }) => kind)).toEqual(['roof', 'facade']);
		expect(patches.every(({ particles }) => particles.length > 2)).toBe(true);
	}
);

test('the integrated study is identical after a portable exhausted-budget checkpoint', () => {
	const doc = architectureStudyRecipes['subsurface-organic']();
	const baseline = createArchitectureStudyEvaluator().evaluateGraph(doc, options);
	if (!baseline.ok) throw new Error(baseline.message);
	const exhausted = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 1, sliceSteps: 1 },
		options
	);
	if (exhausted.status !== 'budget-exhausted')
		throw new Error(`Expected exhausted budget, got ${exhausted.status}`);
	const resumed = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 4000, sliceSteps: 4000 },
		options,
		JSON.parse(JSON.stringify(exhausted.continuation)) as GraphContinuation
	);
	expect(resumed.status).toBe('complete');
	if (resumed.status === 'complete') expect(resumed.output.outputs).toEqual(baseline.value.outputs);
});

test('active spiral frontier resumes from a JSON checkpoint inside the node', () => {
	const fixture = architectureStudyRecipes['subsurface-organic']();
	const nodes = fixture.nodes.filter(({ id }) => id === 'sprout-spiral');
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes,
		edges: [],
		outputs: { sprouts: { node: 'sprout-spiral', port: 'sprouts' } }
	};
	const first = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 3, sliceSteps: 1 },
		options
	);
	if (first.status !== 'paused') throw new Error(`Expected active frontier, got ${first.status}`);
	expect(first.continuation.active?.stepsUsed).toBe(1);
	const resumed = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 3, sliceSteps: 2 },
		options,
		JSON.parse(JSON.stringify(first.continuation)) as GraphContinuation
	);
	const cold = createArchitectureStudyEvaluator().evaluateGraph(doc, options);
	if (resumed.status !== 'complete' || !cold.ok) throw new Error('Expected completed frontier');
	expect(resumed.output).toEqual(cold.value);
});

test('an authored budget exposes unprocessed frontier and stable results after seed-preserving reorder', () => {
	const doc = architectureStudyRecipes['subsurface-organic']();
	const spiral = doc.nodes.find(({ op }) => op === 'sprout-spiral');
	if (!spiral) throw new Error('Expected spiral fixture');
	const { params } = spiral as { params: Parameters<ValueNode['run']>[1] };
	const compact = (budget: number, frontier = params.frontier): GraphDoc => ({
		format: 'dataflow/1',
		nodes: [{ ...spiral, params: { ...params, budget, frontier } }],
		edges: [],
		outputs: {
			sprouts: { node: spiral.id, port: 'sprouts' },
			progress: { node: spiral.id, port: 'progress' }
		}
	});
	const run = createArchitectureStudyEvaluator();
	const first = run.evaluateGraph(compact(1), options);
	const full = run.evaluateGraph(compact(3), options);
	const reordered = run.evaluateGraph(compact(3, params.frontier.toReversed()), options);
	if (!first.ok || !full.ok || !reordered.ok) throw new Error('Expected spiral graph evaluations');
	const one = first.value.nodes[spiral.id] as Value<'sprout-spiral'>;
	const all = full.value.nodes[spiral.id] as Value<'sprout-spiral'>;
	const reverse = reordered.value.nodes[spiral.id] as Value<'sprout-spiral'>;
	expect(one.progress.stepsUsed).toBe(1);
	expect(one.progress.remaining).toHaveLength(2);
	expect(one.sprouts).toEqual(all.sprouts.slice(0, 1));
	expect(reverse.sprouts.toReversed()).toEqual([...all.sprouts]);
});

type ValueNode = NodeOutput<'sprout-spiral'>;
