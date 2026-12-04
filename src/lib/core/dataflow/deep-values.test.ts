import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	encodeGraphDoc,
	readGraphDoc,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

type Chain = { n: Chain } | null;
const depth = 25_000;
function chain() {
	let value: Chain = null;
	for (let i = 0; i < depth; i++) value = { n: value };
	return value;
}
function count(value: Chain) {
	let length = 0;
	for (let next = value; next; next = next.n) length++;
	return length;
}
const source = {
	id: 'source',
	ports: { inputs: [], outputs: ['value'] },
	run: () => ({ ok: true, value: chain() })
} satisfies Op<undefined, Chain, undefined>;
const measure = {
	id: 'measure',
	ports: { inputs: ['in'], outputs: ['value'] },
	run: (value) => ({ ok: true, value: count(value) })
} satisfies Op<Chain, number, undefined>;
const registry = createOpRegistry([source, measure]);
const doc: GraphDoc = {
	format: 'dataflow/1',
	nodes: [
		{ id: 'a', op: source.id },
		{ id: 'b', op: measure.id }
	],
	edges: [{ id: 'link', from: { node: 'a', port: 'value' }, to: { node: 'b', port: 'in' } }],
	outputs: { length: { node: 'b', port: 'value' } }
};
test('cold and warm evaluations detach a 25,000-deep output without recursion', () => {
	const evaluator = createGraphEvaluator(registry);
	for (let run = 0; run < 2; run++) {
		const result = evaluator.evaluateGraph(doc);
		if (!result.ok) throw new Error(result.message);
		expect(result.value.outputs.length).toBe(depth);
		expect(count(result.value.nodes.a as Chain)).toBe(depth);
	}
});
test('a 25,000-deep value survives a JSON checkpoint and resume', () => {
	const evaluator = createGraphEvaluator(registry);
	const budget = { stepLimit: 2, sliceSteps: 1 };
	const paused = evaluator.advanceGraph(doc, budget);
	if (paused.status !== 'paused') throw new Error(JSON.stringify(paused));
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	const resumed = evaluator.advanceGraph(doc, budget, {}, saved);
	if (resumed.status !== 'complete') throw new Error(JSON.stringify(resumed));
	expect(resumed.output.outputs.length).toBe(depth);
	expect(count(resumed.output.nodes.a as Chain)).toBe(depth);
});

test('a document can encode and read 25,000-deep parameters', () => {
	const deepDoc: GraphDoc = {
		...doc,
		nodes: [{ ...doc.nodes[0], params: chain() }, doc.nodes[1]]
	};
	const parsed = readGraphDoc(JSON.parse(encodeGraphDoc(deepDoc)));
	if (!parsed.ok) throw new Error(parsed.message);
	expect(count(parsed.value.nodes[0].params as Chain)).toBe(depth);
});
