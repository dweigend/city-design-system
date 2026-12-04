import { expect, test } from 'bun:test';
import { Random } from '../random';
import { encodeKey } from '../ref';
import { add, doc, example, registry } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	parseGraphDoc,
	serializeGraphDoc,
	validateGraph,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

test('a registered operation keeps its typed direct entry and composes in a graph', () => {
	expect(registry.get('add')?.run(2, { by: 3 })).toEqual({ ok: true, value: 5 });
	expect(example()).toEqual({
		ok: true,
		value: { outputs: { sum: 10 }, nodes: { a: 5, b: 10 }, order: ['a', 'b'] }
	});
});

test('registration keeps insertion order and rejects duplicates', () => {
	const ports = { inputs: [], outputs: [] };
	const run = () => ({ ok: true, value: undefined }) as const;
	const first = { id: 'first', ports, run };
	const second = { id: 'second', ports, run };
	const registered = createOpRegistry([second, first]);
	expect(registered.ids).toEqual(['second', 'first']);
	expect(registered.get('first')).toBe(first);
	expect(registered.get('missing')).toBeUndefined();
	expect(() => createOpRegistry([first, first])).toThrow(RangeError);
});

test('graph documents round-trip canonically and reject non-JSON parameters at the node', () => {
	const unordered = { ...doc, nodes: [...doc.nodes].reverse() };
	expect(serializeGraphDoc(unordered)).toBe(serializeGraphDoc(doc));
	expect(parseGraphDoc(JSON.parse(serializeGraphDoc(doc)))).toEqual({ ok: true, value: doc });
	expect(parseGraphDoc({ ...doc, format: 'dataflow/2' })).toMatchObject({
		ok: false,
		code: 'invalid-format'
	});
	const circular: Record<string, unknown> = {};
	circular.self = circular;
	for (const params of [
		circular,
		{ by: Infinity },
		{ by: undefined },
		new Map(),
		{ by: () => 3 }
	]) {
		const invalid = { ...doc, nodes: [{ ...doc.nodes[0], params }, doc.nodes[1]] };
		expect(parseGraphDoc(invalid)).toMatchObject({
			ok: false,
			code: 'invalid-parameters',
			nodeId: 'a'
		});
		expect(createGraphEvaluator(registry).evaluateGraph(invalid)).toMatchObject({
			ok: false,
			code: 'invalid-parameters',
			nodeId: 'a'
		});
	}
});

test('graph validation addresses bad wiring, operations and port kinds', () => {
	const edge = doc.edges[0];
	const input = doc.inputs[0];
	const expectError = (changes: Partial<GraphDoc>, code: string, address: object) =>
		expect(validateGraph({ ...doc, ...changes }, registry)).toMatchObject({
			ok: false,
			code,
			...address
		});
	expectError({ nodes: [...doc.nodes, doc.nodes[0]] }, 'duplicate-node', { nodeId: 'a' });
	expectError({ nodes: [{ ...doc.nodes[0], op: 'absent' }, doc.nodes[1]] }, 'unknown-op', {
		nodeId: 'a'
	});
	expectError({ edges: [edge, edge] }, 'duplicate-edge', { edgeId: 'sum' });
	expectError({ inputs: [input, input] }, 'duplicate-input', { inputId: 'initial' });
	expectError({ inputs: [{ ...input, kind: 'text' }] }, 'incompatible-kind', {
		nodeId: 'a',
		inputId: 'initial'
	});
	expectError({ inputs: [] }, 'missing-input', { nodeId: 'a', port: 'number' });
	expectError(
		{ edges: [{ ...edge, from: { node: 'absent', port: 'sum' } }] },
		'dangling-endpoint',
		{ edgeId: 'sum', nodeId: 'absent' }
	);
	expectError(
		{ edges: [{ ...edge, from: { node: 'a', port: 'absent' } }] },
		'unknown-output-port',
		{ edgeId: 'sum', port: 'absent' }
	);
	expectError({ edges: [{ ...edge, to: { node: 'b', port: 'absent' } }] }, 'unknown-input-port', {
		edgeId: 'sum',
		port: 'absent'
	});
	expectError({ edges: [{ ...edge, to: { node: 'a', port: 'number' } }] }, 'self-loop', {
		edgeId: 'sum',
		nodeId: 'a'
	});
	expectError({ edges: [edge, { ...edge, id: 'two' }] }, 'duplicate-writer', {
		edgeId: 'two',
		nodeId: 'b'
	});
	expectError({ outputs: { bad: { node: 'b', port: 'absent' } } }, 'unknown-output-port', {
		outputName: 'bad',
		nodeId: 'b'
	});
	expectError(
		{
			inputs: [],
			edges: [edge, { id: 'back', from: { node: 'b', port: 'sum' }, to: input.to }]
		},
		'cycle',
		{ nodeId: 'a' }
	);

	const text = {
		id: 'text',
		ports: { inputs: [], outputs: ['text'] },
		portSpecs: { inputs: [], outputs: [{ name: 'text', kind: 'text' }] },
		run: () => ({ ok: true, value: 'wrong kind' })
	} satisfies Op<undefined, string, undefined>;
	expect(
		validateGraph(
			{
				...doc,
				nodes: [...doc.nodes, { id: 'text', op: 'text' }],
				inputs: [],
				edges: [edge, { id: 'bad', from: { node: 'text', port: 'text' }, to: input.to }]
			},
			createOpRegistry([add, text])
		)
	).toMatchObject({
		ok: false,
		code: 'incompatible-kind',
		edgeId: 'bad',
		nodeId: 'a'
	});
});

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
		{ format: 'dataflow-continuation/2' },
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
