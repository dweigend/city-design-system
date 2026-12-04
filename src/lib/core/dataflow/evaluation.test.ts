import { expect, test } from 'bun:test';
import { add, doc } from './example';
import { createGraphEvaluator, createOpRegistry, type GraphDoc, type Op } from './index';

test('the smallest ready UTF-16 node wins after each step across both array permutations', () => {
	const start = {
		id: 'start',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: 1 })
	} satisfies Op<undefined, number, undefined>;
	const graph: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'ä', op: 'start' },
			{ id: 'E', op: 'start' },
			{ id: 'A', op: 'add', params: { by: 4 } },
			{ id: 'a', op: 'add', params: { by: 9 } }
		],
		edges: [
			{ id: 'EA', from: { node: 'E', port: 'out' }, to: { node: 'A', port: 'number' } },
			{ id: 'äa', from: { node: 'ä', port: 'out' }, to: { node: 'a', port: 'number' } }
		],
		outputs: { low: { node: 'A', port: 'sum' }, high: { node: 'a', port: 'sum' } }
	};
	const ops = createOpRegistry([start, add]);
	const expected = {
		ok: true as const,
		value: {
			outputs: { low: 5, high: 10 },
			nodes: { E: 1, A: 5, ä: 1, a: 10 },
			order: ['E', 'A', 'ä', 'a']
		}
	};
	expect(createGraphEvaluator(ops).evaluateGraph(graph)).toEqual(expected);
	expect(
		createGraphEvaluator(ops).evaluateGraph({
			...graph,
			edges: [...graph.edges].reverse(),
			nodes: [...graph.nodes].reverse()
		})
	).toEqual(expected);
});

test('only affected revisions rerun and incremental results equal a cold run', () => {
	const calls: string[] = [];
	const op = {
		id: 'add',
		ports: { inputs: ['number'], outputs: ['sum'] },
		run: (input, params) => ({ ok: true, value: input + params.by }),
		runWithContext(input, params, { runKey }) {
			calls.push(runKey.nodeId);
			return this.run(input, params);
		}
	} satisfies Op<number, number, { by: number; label?: string }>;
	const ops = createOpRegistry([op]);
	const evaluator = createGraphEvaluator(ops);
	const inputs = { initial: { revision: 'r1', value: 2 } };
	const options = { inputs, seed: -1 };
	expect(evaluator.evaluateGraph(doc, options)).toMatchObject({
		ok: true,
		value: { outputs: { sum: 10 } }
	});
	const changed = {
		...doc,
		nodes: [doc.nodes[0], { ...doc.nodes[1], params: { by: 6, label: 'b' } }]
	};
	const incremental = evaluator.evaluateGraph(changed, options);
	expect(calls).toEqual(['a', 'b', 'b']);
	const permuted = {
		...changed,
		nodes: [{ ...doc.nodes[1], params: { label: 'b', by: 6 } }, doc.nodes[0]]
	};
	expect(evaluator.evaluateGraph(permuted, { ...options, seed: 0xffffffff })).toEqual(incremental);
	expect(calls).toEqual(['a', 'b', 'b']);
	expect(createGraphEvaluator(ops).evaluateGraph(changed, options)).toEqual(incremental);
	expect(calls).toEqual(['a', 'b', 'b', 'a', 'b']);
	expect(
		evaluator.evaluateGraph(changed, {
			...options,
			inputs: { initial: { revision: 'r2', value: 3 } }
		})
	).toMatchObject({ ok: true, value: { outputs: { sum: 12 } } });
	expect(calls).toEqual(['a', 'b', 'b', 'a', 'b', 'a', 'b']);
	const rebound = { ...changed, inputs: [{ ...doc.inputs[0], id: 'alternate' }] };
	expect(
		evaluator.evaluateGraph(rebound, {
			...options,
			inputs: { alternate: { revision: 'r2', value: 4 } }
		})
	).toMatchObject({ ok: true, value: { outputs: { sum: 13 } } });
	expect(calls.slice(-2)).toEqual(['a', 'b']);
});
