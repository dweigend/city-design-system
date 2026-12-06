import { expect, test } from 'bun:test';
import type { GraphContinuation, GraphDoc } from '../../core/dataflow';
import { createTerrainSampler } from '../../domain/subsurface';
import { architectureNodeSpecs, createArchitectureGraphEvaluator } from './index';

const roof = {
	id: 'roof',
	body: 'house',
	kind: 'roof',
	outer: [
		[0, 0, 5],
		[4, 0, 5],
		[4, 4, 5],
		[0, 4, 5]
	],
	anchorSeeds: [[0.8, 0.7, 5]],
	light: 1,
	moisture: 0.9,
	exposure: 0
};
const plants = ['a', 'b', 'c'].map((id, i) => ({
	id,
	archetype: 'tree',
	size: 3,
	position: [2 * i, 0]
}));
const site = {
	id: 'site',
	op: 'subsurface-site',
	params: {
		version: 'subsurface/1',
		address: 'ground',
		terrain: { mode: 'flat', datumZ: 0, origin: [0, 0] }
	}
};

function makeVerdure(op: 'branching-vegetation' | 'surface-colonization'): GraphDoc {
	const isPlant = op === 'branching-vegetation';
	return {
		format: 'dataflow/1',
		nodes: [
			...(isPlant ? [site] : []),
			{
				id: op,
				op,
				params: {
					version: 'organic-growth/1',
					budget: isPlant ? plants.length : 1000,
					frontier: isPlant ? plants : [roof]
				}
			}
		],
		edges: isPlant
			? [{ id: 'survey', from: { node: 'site', port: 'site' }, to: { node: op, port: 'site' } }]
			: [],
		outputs: { result: { node: op, port: isPlant ? 'plants' : 'colonies' } }
	};
}

test.each(['branching-vegetation', 'surface-colonization'] as const)(
	'%s stops inside the operation and resumes byte-identically from portable JSON',
	(op) => {
		const doc = makeVerdure(op);
		const options = { seed: 35 };
		const cold = createArchitectureGraphEvaluator().evaluateGraph(doc, options);
		if (!cold.ok) throw new Error(cold.message);
		const stepLimit = op === 'branching-vegetation' ? 2 : 1;
		const paused = createArchitectureGraphEvaluator().advanceGraph(
			doc,
			{ stepLimit, sliceSteps: 1 },
			options
		);
		if (paused.status !== 'paused' && paused.status !== 'budget-exhausted')
			throw new Error(paused.status);
		const inner =
			op === 'branching-vegetation'
				? createArchitectureGraphEvaluator().advanceGraph(
						doc,
						{ stepLimit, sliceSteps: 1 },
						options,
						paused.continuation
					)
				: paused;
		if (inner.status !== 'budget-exhausted') throw new Error(inner.status);
		expect(inner.continuation.active?.stepsUsed).toBe(1);
		const portable = JSON.parse(JSON.stringify(inner.continuation)) as GraphContinuation;
		const evaluator = createArchitectureGraphEvaluator();
		const middle = evaluator.advanceGraph(
			doc,
			{ stepLimit: 1100, sliceSteps: 1 },
			options,
			portable
		);
		expect(middle.status).toBe('paused');
		if (middle.status !== 'paused') throw new Error(middle.status);
		const resumed = evaluator.advanceGraph(
			doc,
			{ stepLimit: 1100, sliceSteps: 1100 },
			options,
			JSON.parse(JSON.stringify(middle.continuation)) as GraphContinuation
		);
		if (resumed.status !== 'complete') throw new Error(resumed.status);
		expect(resumed.output).toEqual(cold.value);
		expect(JSON.stringify(resumed.output.outputs)).toBe(JSON.stringify(cold.value.outputs));
	}
);

test('forage links reject a collision-free terrace chord that daylights between covered endpoints', () => {
	const terrain = {
		mode: 'terrace',
		datumZ: 0,
		origin: [0, 0],
		grade: [0.2, 0],
		terraceRiseM: 1,
		terraceRampFraction: 0.2
	};
	const frontier = [{ address: 'first', position: [1, 0, -0.2], service: 'root' }];
	const sinks = [{ address: 'last', position: [6, 0, 0.8], service: 'root' }];
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ ...site, params: { ...site.params, terrain } },
			{
				id: 'forage',
				op: 'forage-network',
				params: { version: 'organic-growth/1', frontier, sinks, budget: 1 }
			}
		],
		edges: [
			{ id: 'ground', from: { node: 'site', port: 'site' }, to: { node: 'forage', port: 'site' } }
		],
		outputs: { links: { node: 'forage', port: 'links' } }
	};
	const evaluator = createArchitectureGraphEvaluator();
	expect(evaluator.evaluateGraph({ ...doc, edges: [] })).toMatchObject({
		ok: true,
		value: { outputs: { links: [expect.objectContaining({ source: 'first', sink: 'last' })] } }
	});
	expect(evaluator.evaluateGraph(doc)).toMatchObject({
		ok: true,
		value: { outputs: { links: [] } }
	});
});

test('the palette terrain node samples a different elevation after switching flat to slope', () => {
	const node = architectureNodeSpecs.find(({ op }) => op === 'subsurface-site');
	if (!node) throw new Error('Expected the subsurface site palette node');
	const { terrain } = node.create() as { terrain: Parameters<typeof createTerrainSampler>[0] };
	const height = createTerrainSampler(terrain).sampleTerrainHeight(8, 2);
	expect(
		createTerrainSampler({ ...terrain, mode: 'slope' }).sampleTerrainHeight(8, 2)
	).toBeGreaterThan(height);
});
