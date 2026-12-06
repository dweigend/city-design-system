import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type GraphDoc } from '../dataflow';
import { archetype, grammar, jsonRoundTrip, oneSlice, rule, singleStep } from './fixtures.test';
import { definePortAssemblyOp } from './index';

test('port Op.advance is byte-identical across slicing, JSON restore and a verified cache hit', () => {
	const assembly = grammar({ archetypes: [archetype('x')], neighbors: [rule('x', 'x')] });
	const op = definePortAssemblyOp({
		revision: 'rules/1',
		fieldReader: ({ to }, placements) => Number(placements.length === 0 || placements[0].to === to),
		conflicts: () => false
	});
	const advance = op.advance;
	if (!advance) throw new Error('Expected a bounded port assembly operation');
	let calls = 0;
	const registry = createOpRegistry([
		{
			...op,
			advance: (...args: Parameters<typeof advance>) => {
				calls++;
				return advance(...args);
			}
		}
	]);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'assemble', op: op.id, params: { grammar: assembly, placementCount: 2 } }],
		edges: [],
		inputs: [{ id: 'seeds', to: { node: 'assemble', port: 'seedPorts' } }],
		outputs: { assembly: { node: 'assemble', port: 'assembly' } }
	};
	const options = {
		seed: 1,
		inputs: {
			seeds: { revision: 'seed/1', value: [{ id: 'root', archetypeId: 'x', portId: 'exit' }] }
		}
	};
	const evaluator = createGraphEvaluator(registry);
	const full = evaluator.advanceGraph(doc, oneSlice, options);
	expect(full).toMatchObject({
		status: 'complete',
		output: { outputs: { assembly: { placements: [{ index: 0 }, { index: 1 }] } } }
	});
	const callsBeforeCache = calls;
	expect(callsBeforeCache).toBe(1);
	expect(JSON.stringify(evaluator.advanceGraph(doc, oneSlice, options))).toBe(JSON.stringify(full));
	expect(calls).toBe(callsBeforeCache);

	for (const roundTrip of [false, true]) {
		let slicedEvaluator = createGraphEvaluator(registry);
		let result = slicedEvaluator.advanceGraph(doc, singleStep, options);
		expect(result.status).toBe('paused');
		let stepsUsed = 0;
		while (result.status === 'paused') {
			stepsUsed += result.stepsUsed;
			if (roundTrip) slicedEvaluator = createGraphEvaluator(registry);
			const saved = roundTrip ? jsonRoundTrip(result.continuation) : result.continuation;
			result = slicedEvaluator.advanceGraph(doc, singleStep, options, saved);
		}
		expect(result.status).toBe('complete');
		if (result.status !== 'complete') return;
		expect(JSON.stringify({ ...result, stepsUsed: stepsUsed + result.stepsUsed })).toBe(
			JSON.stringify(full)
		);
	}
});
