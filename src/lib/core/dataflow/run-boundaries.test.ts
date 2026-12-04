import { expect, test } from 'bun:test';
import { doc, registry } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	type ActiveNode,
	type GraphAddress,
	type GraphContinuation,
	type GraphDoc,
	type GraphFailure,
	type Op
} from './index';

const options = { inputs: { initial: { revision: 'fixed', value: 2 } } };
const budget = { stepLimit: 2, sliceSteps: 1 };

test('hidden and symbol input bindings are rejected, and an input revision invalidates a checkpoint', () => {
	const evaluator = createGraphEvaluator(registry);
	const hidden = Object.defineProperty({}, 'initial', { value: options.inputs.initial });
	const symbol = { ...options.inputs, [Symbol('extra')]: options.inputs.initial };
	for (const inputs of [hidden, symbol])
		expect(evaluator.evaluateGraph(doc, { inputs })).toMatchObject({
			ok: false,
			code: 'invalid-input'
		});
	const paused = evaluator.advanceGraph(doc, budget, options);
	if (paused.status !== 'paused') throw new Error('Expected checkpoint');
	expect(
		evaluator.advanceGraph(
			doc,
			budget,
			{
				inputs: { initial: { ...options.inputs.initial, revision: 'changed' } }
			},
			paused.continuation
		)
	).toMatchObject({ status: 'error', code: 'invalid-continuation' });
});

test('node positions do not affect a compact run fingerprint', () => {
	const evaluator = createGraphEvaluator(registry);
	const paused = evaluator.advanceGraph(doc, budget, options);
	if (paused.status !== 'paused') throw new Error('Expected checkpoint');
	expect(paused.continuation.fingerprint).toMatch(/^[a-f0-9]{64}$/);
	const moved = {
		...doc,
		nodes: doc.nodes.map((node) => ({ ...node, position: { x: 70, y: -3 } }))
	};
	expect(evaluator.advanceGraph(moved, budget, options, paused.continuation)).toMatchObject({
		status: 'complete',
		output: { outputs: { sum: 10 } }
	});
});

test('a throwing getter identifies the source port when published or read through an edge', () => {
	const source = {
		id: 'source',
		ports: { inputs: [], outputs: ['out', 'other'] },
		run: () => ({
			ok: true,
			value: {
				get out(): number {
					throw new Error('Getter failed');
				},
				other: 0
			}
		})
	} satisfies Op<undefined, { out: number; other: number }, undefined>;
	const sink = {
		id: 'sink',
		ports: { inputs: ['in'], outputs: ['out'] },
		run: (value) => ({ ok: true, value })
	} satisfies Op<number, number, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([source, sink]));
	const direct: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'a', op: source.id }],
		edges: [],
		outputs: { out: { node: 'a', port: 'out' } }
	};
	const edge: GraphDoc = {
		...direct,
		nodes: [...direct.nodes, { id: 'b', op: sink.id }],
		edges: [{ id: 'edge', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'in' } }],
		outputs: { out: { node: 'b', port: 'out' } }
	};
	const address: GraphAddress = { nodeId: 'a', port: 'out' };
	const failure: GraphFailure = {
		ok: false,
		code: 'operation-error',
		message: 'Getter failed',
		...address
	};
	for (const graph of [direct, edge]) expect(evaluator.evaluateGraph(graph)).toEqual(failure);
});

test('the public active-node type matches the continuation signature', () => {
	const checkpoint = (value: ActiveNode): GraphContinuation['active'] => value;
	const active = { stepsUsed: 1, state: null, random: [] };
	expect(checkpoint(active)).toBe(active);
});
