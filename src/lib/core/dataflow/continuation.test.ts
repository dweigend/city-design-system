import { expect, test } from 'bun:test';
import { Random } from '../random';
import { encodeKey } from '../ref';
import { add, doc } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

function iterativeFixture() {
	const visited: number[] = [];
	const walk = {
		id: 'walk',
		version: '2',
		ports: { inputs: ['start'], outputs: ['samples', 'summary'] },
		portSpecs: {
			inputs: [{ name: 'start', kind: 'number' }],
			outputs: [
				{ name: 'samples', kind: 'number-list' },
				{ name: 'summary', kind: 'number' }
			]
		},
		run: () => ({ ok: false, code: 'direct', message: 'Use the graph driver' }),
		advance(input, { count }, previous, budget, context) {
			expect(context.runKey.generatorVersion).toBe('2');
			const samples = [...(previous ?? [])];
			const geometry = context.deriveRandom('geometry');
			expect(context.deriveRandom('geometry')).toBe(geometry);
			const detail = context.deriveRandom('detail');
			const stepsUsed = Math.min(count - samples.length, budget.sliceSteps);
			for (let i = 0; i < stepsUsed; i++) {
				visited.push(samples.length);
				samples.push(input + geometry.number() + detail.number());
			}
			if (samples.length < count) return { status: 'paused', continuation: samples, stepsUsed };
			return {
				status: 'complete',
				output: { samples, summary: samples.reduce((a, b) => a + b, 0) },
				stepsUsed
			};
		}
	} satisfies Op<
		number,
		{ samples: number[]; summary: number },
		{ count: number },
		'direct',
		number[]
	>;
	const ops = createOpRegistry([add, walk]);
	const graph: GraphDoc = {
		...doc,
		nodes: [doc.nodes[0], { id: 'walk', op: 'walk', params: { count: 5 } }, doc.nodes[1]],
		edges: [
			{ id: 'start', from: { node: 'a', port: 'sum' }, to: { node: 'walk', port: 'start' } },
			{ id: 'summary', from: { node: 'walk', port: 'summary' }, to: { node: 'b', port: 'number' } }
		],
		outputs: { ...doc.outputs, samples: { node: 'walk', port: 'samples' } }
	};
	const options = { seed: -7, inputs: { initial: { revision: 'test', value: 2 } } };
	return { ops, graph, options, visited };
}

test('portable slices resume both keyed streams and complete without replaying prior steps', () => {
	const { ops, graph, options, visited } = iterativeFixture();
	let checkpoint: GraphContinuation | undefined;
	const seen: string[] = [];
	for (let i = 0; i < 7; i++) {
		const evaluator = createGraphEvaluator(ops);
		const result = evaluator.advanceGraph(
			graph,
			{ stepLimit: i < 3 ? 3 : 7, sliceSteps: 1 },
			options,
			checkpoint
		);
		seen.push(result.status);
		expect(result).toHaveProperty('stepsUsed', 1);
		if (result.status === 'complete') {
			expect(visited).toEqual([0, 1, 2, 3, 4]);
			expect(createGraphEvaluator(ops).evaluateGraph(graph, options)).toEqual({
				ok: true,
				value: result.output
			});
			const root = Random.create({ seed: options.seed });
			const a = root.derive(encodeKey(['walk', 'geometry']));
			const b = root.derive(encodeKey(['walk', 'detail']));
			expect(result.output.outputs.samples).toEqual(
				Array.from({ length: 5 }, () => 5 + a.number() + b.number())
			);
		} else {
			if (result.status === 'error') throw new Error(result.message);
			checkpoint = JSON.parse(JSON.stringify(result.continuation));
		}
	}
	expect(seen).toEqual([
		'paused',
		'paused',
		'budget-exhausted',
		'paused',
		'paused',
		'paused',
		'complete'
	]);
});

test('the driver declares invalid budgets and altered checkpoints', () => {
	const { ops, graph, options } = iterativeFixture();
	const evaluator = createGraphEvaluator(ops);
	for (const budget of [
		{ stepLimit: 0, sliceSteps: 1 },
		{ stepLimit: 2, sliceSteps: 3 },
		{ stepLimit: 2, sliceSteps: 1.5 },
		{ stepLimit: Infinity, sliceSteps: 1 }
	])
		expect(evaluator.advanceGraph(graph, budget, options)).toMatchObject({
			status: 'error',
			code: 'invalid-budget'
		});

	const budget = { stepLimit: 7, sliceSteps: 2 };
	const paused = evaluator.advanceGraph(graph, budget, options);
	if (paused.status !== 'paused')
		throw new Error('Expected a checkpoint with an active random walk');
	for (const edit of [
		{ format: 'dataflow-continuation/5' },
		{ cursor: 9 },
		{ stepsUsed: -1 },
		{ active: { ...paused.continuation.active, state: null } }
	]) {
		const changed = { ...paused.continuation, ...edit } as GraphContinuation;
		expect(evaluator.advanceGraph(graph, budget, options, changed)).toMatchObject({
			status: 'error',
			code: 'invalid-continuation'
		});
	}
	expect(
		evaluator.advanceGraph(graph, budget, { ...options, seed: 3 }, paused.continuation)
	).toMatchObject({ status: 'error', code: 'invalid-continuation' });
});

test('operation exhaustion can suspend an active node before consuming the remaining budget', () => {
	const op = {
		id: 'pair',
		ports: { inputs: [], outputs: ['count'] },
		run: () => ({ ok: true, value: 2 }),
		advance: (_input, _params, state, { sliceSteps }) => {
			if (sliceSteps < 2)
				return { status: 'budget-exhausted', continuation: 'start', stepsUsed: 0 };
			if (state !== undefined && state !== 'start')
				return {
					status: 'error',
					code: 'invalid-continuation',
					message: 'Expected the saved step'
				};
			return { status: 'complete', output: 2, stepsUsed: 2 };
		}
	} satisfies Op<undefined, number, undefined, string, 'start'>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const graph: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'pair', op: op.id }],
		edges: [],
		outputs: { count: { node: 'pair', port: 'count' } }
	};
	const result = evaluator.advanceGraph(graph, { stepLimit: 1, sliceSteps: 1 });
	if (result.status !== 'budget-exhausted') throw new Error('Expected operation exhaustion');
	expect(result.stepsUsed).toBe(0);
	const checkpoint = JSON.parse(JSON.stringify(result.continuation));
	expect(
		evaluator.advanceGraph(graph, { stepLimit: 2, sliceSteps: 2 }, {}, checkpoint)
	).toMatchObject({ status: 'complete', stepsUsed: 2, output: { outputs: { count: 2 } } });
});
