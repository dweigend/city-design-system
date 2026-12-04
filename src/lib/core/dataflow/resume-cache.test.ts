import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

test('a warm iterative node obeys smaller budgets across voluntary pauses', () => {
	let calls = 0;
	const op = {
		id: 'walk',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: 5 }),
		advance: (_input, _params, state) => {
			calls++;
			const next = (state ?? 0) + 1;
			return next === 5
				? { status: 'complete', output: next, stepsUsed: 1 }
				: { status: 'paused', continuation: next, stepsUsed: 1 };
		}
	} satisfies Op<undefined, number, undefined, string, number>;
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'walk', op: op.id }],
		edges: [],
		outputs: { out: { node: 'walk', port: 'out' } }
	};
	const registry = createOpRegistry([op]);
	const warm = createGraphEvaluator(registry);
	expect(warm.evaluateGraph(doc)).toMatchObject({ ok: true, value: { outputs: { out: 5 } } });
	for (const steps of [2, 3]) {
		const budget = { stepLimit: steps, sliceSteps: steps };
		const cold = createGraphEvaluator(registry).advanceGraph(doc, budget);
		expect(cold).toMatchObject({ status: 'budget-exhausted', stepsUsed: steps });
		expect(warm.advanceGraph(doc, budget)).toEqual(cold);
	}
	const before = calls;
	expect(warm.advanceGraph(doc, { stepLimit: 5, sliceSteps: 5 })).toMatchObject({
		status: 'complete',
		stepsUsed: 5,
		output: { outputs: { out: 5 } }
	});
	expect(calls).toBe(before);
});

test('resumed nodes populate and hit the evaluator cache and rebind upstream aliases', () => {
	let calls = 0;
	const source = {
		id: 'source',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: { n: 17 } })
	} satisfies Op<undefined, { n: number }, undefined>;
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['in'], outputs: ['out'] },
		run: (row) => {
			calls++;
			return { ok: true, value: { row } };
		}
	} satisfies Op<{ n: number }, { row: { n: number } }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([source, wrap]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'a', op: source.id },
			{ id: 'b', op: wrap.id }
		],
		edges: [{ id: 'link', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'in' } }],
		outputs: {}
	};
	const budget = { stepLimit: 2, sliceSteps: 1 };
	function resume() {
		const paused = evaluator.advanceGraph(doc, budget);
		if (paused.status !== 'paused') throw new Error('Expected checkpoint');
		const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
		const resumed = evaluator.advanceGraph(doc, budget, {}, saved);
		if (resumed.status !== 'complete') throw new Error('Expected completed run');
		const { a, b } = resumed.output.nodes;
		expect((b as { row: unknown }).row).toBe(a);
		return a;
	}
	const first = resume();
	expect(calls).toBe(1);
	expect(evaluator.evaluateGraph(doc).ok).toBe(true);
	expect(calls).toBe(1);
	expect(resume()).not.toBe(first);
	expect(calls).toBe(1);
});
