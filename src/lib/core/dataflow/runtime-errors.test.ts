import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type GraphDoc, type Op } from './index';

function fixture(run: Op<unknown, unknown, undefined>['run']) {
	const op = { id: 'test', ports: { inputs: ['in'], outputs: ['out'] }, run };
	const graph: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'a', op: 'test' },
			{ id: 'b', op: 'test' }
		],
		inputs: [{ id: 'x', to: { node: 'a', port: 'in' } }],
		edges: [{ id: 'link', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'in' } }],
		outputs: { out: { node: 'b', port: 'out' } }
	};
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const options = { inputs: { x: { revision: '1', value: null } } };
	return { evaluator, graph, options };
}

test('invalid input rejects functions, accessors, custom instances and detached buffers', () => {
	const { evaluator, graph } = fixture((input) => ({ ok: true, value: input }));
	const buffer = new ArrayBuffer(4);
	const view = new Uint8Array(buffer);
	structuredClone(buffer, { transfer: [buffer] });
	for (const value of [
		{ map: new Map(), get: () => 1 },
		{
			get unsafe() {
				throw new Error('Accessors must not run');
			}
		},
		new Date(),
		/x/,
		new SharedArrayBuffer(2),
		buffer,
		view
	]) {
		expect(
			evaluator.evaluateGraph(graph, { inputs: { x: { revision: '1', value } } })
		).toMatchObject({ ok: false, code: 'invalid-input', inputId: 'x' });
	}
});

test('invalid seed and budget return declared codes', () => {
	const { evaluator, graph, options } = fixture((value) => ({ ok: true, value }));
	expect(evaluator.evaluateGraph(graph, { ...options, seed: 1.25 })).toMatchObject({
		ok: false,
		code: 'invalid-seed'
	});
	expect(evaluator.advanceGraph(graph, { stepLimit: 0, sliceSteps: 1 }, options)).toMatchObject({
		status: 'error',
		code: 'invalid-budget'
	});
});

test('thrown operation errors and declared contradictions retain the node address', () => {
	const thrown = fixture(() => {
		throw new Error('Failure');
	});
	expect(thrown.evaluator.evaluateGraph(thrown.graph, thrown.options)).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'a'
	});
	const contradiction = fixture(() => ({ ok: false, code: 'contradiction', message: 'Conflict' }));
	expect(
		contradiction.evaluator.evaluateGraph(contradiction.graph, contradiction.options)
	).toMatchObject({ ok: false, code: 'contradiction', nodeId: 'a' });
});

test('the checkpoint driver reports opaque state and mismatched continuations', () => {
	const opaque = fixture(() => ({ ok: true, value: new Date() }));
	const budget = { stepLimit: 2, sliceSteps: 1 };
	expect(opaque.evaluator.advanceGraph(opaque.graph, budget, opaque.options)).toMatchObject({
		status: 'error',
		code: 'invalid-checkpoint'
	});
	const pure = fixture((value) => ({ ok: true, value }));
	const paused = pure.evaluator.advanceGraph(pure.graph, budget, pure.options);
	if (paused.status !== 'paused') throw new Error('Expected checkpoint');
	expect(
		pure.evaluator.advanceGraph(
			pure.graph,
			budget,
			{ ...pure.options, seed: 3 },
			paused.continuation
		)
	).toMatchObject({ status: 'error', code: 'invalid-continuation' });
});

test('the unbounded entry point returns a declared error when an op exhausts its budget', () => {
	const op = {
		id: 'exhaust',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: 1 }),
		advance: () => ({ status: 'budget-exhausted', continuation: 0, stepsUsed: 0 })
	} satisfies Op<undefined, number, undefined, string, number>;
	expect(
		createGraphEvaluator(createOpRegistry([op])).evaluateGraph({
			format: 'dataflow/1',
			nodes: [{ id: 'a', op: op.id }],
			edges: [],
			outputs: {}
		})
	).toMatchObject({ ok: false, code: 'budget-exhausted' });
});
