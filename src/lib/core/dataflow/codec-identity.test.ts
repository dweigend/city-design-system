import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

class Row {
	constructor(readonly n: number) {}
}
for (const make of [(n: number) => ({ n }), (n: number) => new Row(n)]) {
	test(`codec identity survives checkpoint references into ${make(0).constructor.name} outputs`, () => {
		type Value = { n: number };
		const source = {
			id: 'source',
			ports: { inputs: [], outputs: ['out'] },
			run: () => ({ ok: true, value: make(17) }),
			checkpoint: { save: (value) => value.n, restore: (value) => make(value as number) }
		} satisfies Op<undefined, Value, undefined>;
		const pass = {
			id: 'pass',
			ports: { inputs: ['in'], outputs: ['direct', 'wrapped'] },
			run: (value) => ({ ok: true, value: { direct: value, wrapped: [value] } })
		} satisfies Op<Value, { direct: Value; wrapped: Value[] }, undefined>;
		const compare = {
			id: 'compare',
			ports: { inputs: ['source', 'direct', 'wrapped'], outputs: ['same'] },
			run: ({ source: value, direct, wrapped }) => ({
				ok: true,
				value: value === direct && value === wrapped[0]
			})
		} satisfies Op<{ source: Value; direct: Value; wrapped: Value[] }, boolean, undefined>;
		const evaluator = createGraphEvaluator(createOpRegistry([source, pass, compare]));
		const doc: GraphDoc = {
			format: 'dataflow/1',
			nodes: [source, pass, compare].map(({ id }) => ({ id, op: id })),
			edges: [
				{ id: 'a', from: { node: 'source', port: 'out' }, to: { node: 'pass', port: 'in' } },
				{ id: 'b', from: { node: 'source', port: 'out' }, to: { node: 'compare', port: 'source' } },
				{
					id: 'c',
					from: { node: 'pass', port: 'direct' },
					to: { node: 'compare', port: 'direct' }
				},
				{
					id: 'd',
					from: { node: 'pass', port: 'wrapped' },
					to: { node: 'compare', port: 'wrapped' }
				}
			],
			outputs: { same: { node: 'compare', port: 'same' } }
		};
		expect(evaluator.evaluateGraph(doc)).toMatchObject({
			ok: true,
			value: { outputs: { same: true } }
		});
		const budget = { stepLimit: 3, sliceSteps: 2 };
		const paused = evaluator.advanceGraph(doc, budget);
		if (paused.status !== 'paused') throw new Error(JSON.stringify(paused));
		const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
		expect(evaluator.advanceGraph(doc, budget, {}, saved)).toMatchObject({
			status: 'complete',
			output: { outputs: { same: true } }
		});
	});
}

test('active state refers to the restored codec object rather than its saved data', () => {
	const source = {
		id: 'source',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: { child: { n: 9 } } }),
		checkpoint: {
			save: (value) => value.child,
			restore: (snapshot) => ({ child: { ...(snapshot as { n: number }) } })
		}
	} satisfies Op<undefined, { child: { n: number } }, undefined>;
	const compare = {
		id: 'compare',
		ports: { inputs: ['in'], outputs: ['same'] },
		run: () => ({ ok: true, value: true }),
		advance: ({ child }, _params, state) =>
			state
				? { status: 'complete', output: state === child, stepsUsed: 1 }
				: { status: 'paused', continuation: child, stepsUsed: 1 }
	} satisfies Op<{ child: { n: number } }, boolean, undefined, string, { n: number }>;
	const evaluator = createGraphEvaluator(createOpRegistry([source, compare]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'a', op: source.id },
			{ id: 'b', op: compare.id }
		],
		edges: [{ id: 'child', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'in' } }],
		outputs: { same: { node: 'b', port: 'same' } }
	};
	const budget = { stepLimit: 3, sliceSteps: 2 };
	const paused = evaluator.advanceGraph(doc, budget);
	if (paused.status !== 'paused') throw new Error(JSON.stringify(paused));
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	expect(evaluator.advanceGraph(doc, budget, {}, saved)).toMatchObject({
		status: 'complete',
		output: { outputs: { same: true } }
	});
});
