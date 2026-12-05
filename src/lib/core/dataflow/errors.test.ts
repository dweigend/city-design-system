import { expect, test } from 'bun:test';
import { add, doc, registry } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	readGraphDoc,
	resolveGraph,
	type GraphAddress,
	type GraphDoc,
	type GraphDocErrorCode,
	type GraphFailure,
	type Op
} from './index';

test('graph validation addresses bad wiring, operations and port kinds', () => {
	const edge = doc.edges[0];
	const input = doc.inputs[0];
	type Diagnostic = GraphAddress & { message?: string };
	function check(changes: Partial<GraphDoc>, code: GraphDocErrorCode, address: Diagnostic) {
		const result = resolveGraph({ ...doc, ...changes }, registry);
		expect(result).toMatchObject({ ok: false, code, ...address });
	}
	const unknownOp = { ...doc.nodes[0], op: 'absent' };
	check({ nodes: [...doc.nodes, doc.nodes[0]] }, 'duplicate-node', { nodeId: 'a' });
	check({ nodes: [unknownOp, doc.nodes[1]] }, 'unknown-op', { nodeId: 'a' });
	check({ edges: [edge, edge] }, 'duplicate-edge', { edgeId: 'sum' });
	check({ inputs: [input, input] }, 'duplicate-input', { inputId: 'initial' });
	check({ inputs: [{ ...input, kind: 'text' }] }, 'port-type-mismatch', {
		nodeId: 'a',
		inputId: 'initial'
	});
	check({ inputs: [] }, 'missing-input', { nodeId: 'a', port: 'number' });
	const dangling = { ...edge, from: { ...edge.from, node: 'absent' } };
	check({ edges: [dangling] }, 'dangling-endpoint', { edgeId: 'sum', nodeId: 'absent' });
	for (const [end, direction] of [
		['from', 'output'],
		['to', 'input']
	] as const) {
		const bad = { ...edge, [end]: { ...edge[end], port: 'absent' } };
		const address = { edgeId: 'sum', port: 'absent', message: `Unknown ${direction} port` };
		check({ edges: [bad] }, 'unknown-port', address);
	}
	const self = { ...edge, to: input.to };
	check({ edges: [self] }, 'self-loop', { edgeId: 'sum', nodeId: 'a' });
	for (const id of ['second', 'two']) {
		const edgeId = id === 'second' ? 'sum' : id;
		const address = { edgeId, nodeId: 'b', port: 'number' };
		check({ edges: [edge, { ...edge, id }] }, 'duplicate-input-binding', address);
	}
	const outputs = { bad: { node: 'b', port: 'absent' } };
	check({ outputs }, 'unknown-port', { outputName: 'bad', nodeId: 'b' });
	const back = { id: 'back', from: doc.outputs.sum, to: input.to };
	check({ inputs: [], edges: [edge, back] }, 'cycle', { nodeId: 'a' });

	const text = {
		id: 'text',
		ports: { inputs: [], outputs: ['text'] },
		portSpecs: { inputs: [], outputs: [{ name: 'text', kind: 'text' }] },
		run: () => ({ ok: true, value: 'wrong kind' })
	} satisfies Op<undefined, string, undefined>;
	const bad = {
		...doc,
		inputs: [],
		nodes: [...doc.nodes, { id: text.id, op: text.id }],
		edges: [edge, { id: 'bad', from: { node: text.id, port: 'text' }, to: input.to }]
	};
	const result = resolveGraph(bad, createOpRegistry([add, text]));
	expect(result).toMatchObject({
		ok: false,
		code: 'port-type-mismatch',
		edgeId: 'bad',
		nodeId: 'a'
	});
});

test('document shape and version failures distinguish unsupported versions', () => {
	const unsupported = readGraphDoc({ ...doc, format: 'dataflow/2' });
	expect(unsupported).toMatchObject({ ok: false, code: 'unsupported-version' });
	for (const edit of [{ format: undefined }, { format: 1 }, { junk: 1 }]) {
		const malformed = readGraphDoc({ ...doc, ...edit });
		expect(malformed).toMatchObject({ ok: false, code: 'invalid-document' });
	}
});

function fixture(run: Op<unknown, unknown, undefined>['run']) {
	const op = { id: 'test', ports: { inputs: ['number'], outputs: ['sum'] }, run };
	const graph = { ...doc, nodes: doc.nodes.map(({ id }) => ({ id, op: op.id })) };
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const options = { inputs: { initial: { revision: '1', value: 2 } } };
	return { evaluator, graph, options };
}

test('invalid input rejects functions, accessors, custom instances and detached buffers', () => {
	const { evaluator, graph, options } = fixture((input) => ({ ok: true, value: input }));
	const hidden = Object.defineProperty({}, 'initial', { value: options.inputs.initial });
	const symbol = { ...options.inputs, [Symbol('extra')]: options.inputs.initial };
	const invalid = { ok: false, code: 'invalid-input' };
	for (const inputs of [hidden, symbol])
		expect(evaluator.evaluateGraph(graph, { inputs })).toMatchObject(invalid);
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
		const inputs = { initial: { revision: '1', value } };
		const result = evaluator.evaluateGraph(graph, { inputs });
		expect(result).toMatchObject({ ...invalid, inputId: 'initial' });
	}
});

test('invalid seeds and budgets return declared codes', () => {
	const { evaluator, graph, options } = fixture((value) => ({ ok: true, value }));
	const seeded = evaluator.evaluateGraph(graph, { ...options, seed: 1.25 });
	expect(seeded).toMatchObject({ ok: false, code: 'invalid-seed' });
	const invalid = { status: 'error', code: 'invalid-budget' };
	const budgets = [
		[0, 1],
		[2, 3],
		[2, 1.5],
		[Infinity, 1]
	];
	for (const [stepLimit, sliceSteps] of budgets)
		expect(evaluator.advanceGraph(graph, { stepLimit, sliceSteps }, options)).toMatchObject(
			invalid
		);
});

test('thrown operation errors and declared contradictions retain the node address', () => {
	const runs = {
		'operation-error': () => {
			throw new Error('Failure');
		},
		contradiction: () => ({ ok: false as const, code: 'contradiction', message: 'Conflict' })
	};
	for (const [code, run] of Object.entries(runs)) {
		const { evaluator, graph, options } = fixture(run);
		expect(evaluator.evaluateGraph(graph, options)).toMatchObject({ ok: false, code, nodeId: 'a' });
	}
});

test('a throwing getter identifies the source port when published or read through an edge', () => {
	const value = {
		get sum(): number {
			throw new Error('Getter failed');
		},
		other: 0
	};
	const source = {
		id: 'source',
		ports: { inputs: ['number'], outputs: ['sum', 'other'] },
		run: () => ({ ok: true as const, value })
	};
	const evaluator = createGraphEvaluator(createOpRegistry([source, add]));
	const node = { id: 'a', op: source.id };
	const direct = { ...doc, nodes: [node], edges: [], outputs: { sum: doc.edges[0].from } };
	const linked = { ...doc, nodes: [node, doc.nodes[1]] };
	const options = { inputs: { initial: { revision: '1', value: 2 } } };
	const address: GraphAddress = { nodeId: 'a', port: 'sum' };
	const failure: GraphFailure = {
		ok: false,
		code: 'operation-error',
		message: 'Getter failed',
		...address
	};
	for (const graph of [direct, linked])
		expect(evaluator.evaluateGraph(graph, options)).toEqual(failure);
});

test('opaque completed values require a codec to checkpoint', () => {
	const { evaluator, graph, options } = fixture(() => ({ ok: true, value: new Date() }));
	const result = evaluator.advanceGraph(graph, { stepLimit: 2, sliceSteps: 1 }, options);
	expect(result).toMatchObject({ status: 'error', code: 'invalid-checkpoint' });
});
