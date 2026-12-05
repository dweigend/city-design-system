import { expect, test } from 'bun:test';
import { Random } from '../random';
import { encodeKey } from '../ref';
import { add, doc } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	encodeGraphDoc,
	readGraphDoc,
	type ActiveNode,
	type GraphAdvanceResult,
	type GraphContinuation,
	type GraphDoc,
	type GraphEvaluation,
	type GraphOptions,
	type Op,
	type Result
} from './index';

const budget = { stepLimit: 2, sliceSteps: 1 };

function portable(result: GraphAdvanceResult) {
	if (result.status !== 'paused') throw new Error('Expected checkpoint');
	return JSON.parse(JSON.stringify(result.continuation)) as GraphContinuation;
}

function graphFor(ops: string[], edges: GraphDoc['edges'] = []): GraphDoc {
	const nodes = ops.map((op, index) => ({ id: String(index), op }));
	return {
		format: 'dataflow/1',
		nodes,
		edges,
		outputs: { out: { node: String(ops.length - 1), port: 'out' } }
	};
}

function link(from: string, to: string, port = 'in', sourcePort = 'out') {
	return { id: port, from: { node: from, port: sourcePort }, to: { node: to, port } };
}

function completed(result: GraphAdvanceResult) {
	if (result.status !== 'complete') throw new Error(`Expected complete, got ${result.status}`);
	return result.output;
}

function readOutput(result: Result<GraphEvaluation>) {
	if (!result.ok) throw new Error(result.message);
	return result.value.outputs.out;
}

function atomic<Input, Output>(id: string, inputs: string[], run: (input: Input) => Output) {
	return {
		id,
		ports: { inputs, outputs: ['out'] },
		run: (input: Input) => ({ ok: true as const, value: run(input) })
	};
}

function valueCheckpoint<T>(create: () => T, read: (value: T) => unknown) {
	const source = atomic('source', [], create);
	const sink = atomic('sink', ['in'], read);
	const registry = createOpRegistry([source, sink]);
	const graph = graphFor([source.id, sink.id], [link('0', '1')]);
	const evaluator = createGraphEvaluator(registry);
	function resume() {
		const saved = portable(evaluator.advanceGraph(graph, budget));
		return completed(createGraphEvaluator(registry).advanceGraph(graph, budget, {}, saved));
	}
	return { graph, evaluator, resume };
}

test('checkpoint keeps Map keys, sparse arrays and container cycles', () => {
	function create() {
		const value = {
			key: {},
			map: new Map<object, number>(),
			items: [] as object[],
			set: new Set<object>()
		};
		value.map.set(value.key, 17);
		Object.assign(value.key, { owner: value });
		value.items[2] = value;
		value.set.add(value);
		return value;
	}
	const { graph, evaluator, resume } = valueCheckpoint(create, (value) => [
		Reflect.get(value.key, 'owner') === value,
		Object.keys(value.items).join() === '2' && value.items[2] === value,
		value.set.has(value),
		value.map.get(value.key)
	]);
	const out = [true, true, true, 17];
	expect(readOutput(evaluator.evaluateGraph(graph))).toEqual(out);
	expect(resume().outputs.out).toEqual(out);
});

type RowValue = { child: { n: number } };

class Row implements RowValue {
	constructor(readonly child: { n: number }) {}
}

function record(child: RowValue['child']): RowValue {
	return { child };
}

for (const [label, make, codec] of [
	['records', record, undefined],
	['codec-backed records', record, 'child'],
	['codec-backed instances', (child: RowValue['child']) => new Row(child), 'scalar']
] as const) {
	test(`checkpoint keeps output and active state aliases for ${label}`, () => {
		const source = {
			...atomic('source', [], () => make({ n: 17 })),
			checkpoint: codec && {
				save: (value: RowValue) => (codec === 'scalar' ? value.child.n : value.child),
				restore: (data: unknown) =>
					make(typeof data === 'number' ? { n: data } : { ...(data as RowValue['child']) })
			}
		};
		const pass = {
			...atomic('pass', ['in'], (row: RowValue) => ({ row, wrapped: [row] })),
			ports: { inputs: ['in'], outputs: ['row', 'wrapped'] }
		};
		type Inputs = { left: RowValue; right: RowValue; wrapped: RowValue[] };
		const same = ({ left, right, wrapped }: Inputs) =>
			left.child.n === 17 && left === right && left === wrapped[0];
		const compare = {
			...atomic('compare', ['left', 'right', 'wrapped'], same),
			advance: (inputs, _params, saved, { sliceSteps }) => {
				const child = inputs.left.child;
				if (!saved && sliceSteps === 1)
					return { status: 'paused', continuation: { row: inputs.left, child }, stepsUsed: 1 };
				const aliases = !saved || (saved.row === inputs.left && saved.child === child);
				return { status: 'complete', output: same(inputs) && aliases, stepsUsed: saved ? 1 : 2 };
			}
		} satisfies Op<Inputs, boolean, undefined, string, { row: RowValue; child: RowValue['child'] }>;
		const edges = [
			link('0', '1'),
			link('0', '2', 'left'),
			link('1', '2', 'right', 'row'),
			link('1', '2', 'wrapped', 'wrapped')
		];
		const graph = graphFor([source.id, pass.id, compare.id], edges);
		const registry = createOpRegistry([source, pass, compare]);
		const evaluator = createGraphEvaluator(registry);
		expect(readOutput(evaluator.evaluateGraph(graph))).toBe(true);
		for (const sliceSteps of [2, 3]) {
			const saved = portable(evaluator.advanceGraph(graph, { stepLimit: 4, sliceSteps }));
			const fresh = createGraphEvaluator(registry);
			const resumed = fresh.advanceGraph(graph, { stepLimit: 4, sliceSteps: 2 }, {}, saved);
			expect(completed(resumed).outputs.out).toBe(true);
		}
	});
}

test('completed references rebind to current external inputs across a JSON round trip', () => {
	const forward = atomic('forward', ['in'], (value: object) => value);
	type Bindings = { in: object; external: Map<string, object> };
	const compare = atomic(
		'compare',
		['in', 'external'],
		({ in: edge, external }: Bindings) => edge === external.get('value')
	);
	const graph = {
		...graphFor([forward.id, compare.id], [link('0', '1')]),
		inputs: [
			{ id: 'z', to: { node: '0', port: 'in' } },
			{ id: 'a', to: { node: '1', port: 'external' } }
		]
	};
	function options(): GraphOptions {
		const shared = {};
		return {
			inputs: {
				a: { value: new Map([['value', shared]]), revision: '1' },
				z: { value: shared, revision: '1' }
			}
		};
	}
	const registry = createOpRegistry([forward, compare]);
	const evaluator = createGraphEvaluator(registry);
	expect(readOutput(evaluator.evaluateGraph(graph, options()))).toBe(true);
	const saved = portable(evaluator.advanceGraph(graph, budget, options()));
	const result = createGraphEvaluator(registry).advanceGraph(graph, budget, options(), saved);
	expect(completed(result).outputs.out).toBe(true);
});

test('active state preserves descriptors, extensibility, shared buffers and parameter identity', () => {
	function state(params: object) {
		const map = Object.assign(new Map([['k', 9]]), { meta: 7 });
		const set = Object.assign(new Set([map]), { meta: 8 });
		const sealed = Object.seal({ x: 5 });
		const frozen = Object.freeze({ x: 1 });
		const hidden = Object.defineProperty({}, 'hidden', { value: frozen, configurable: true });
		const view = new Uint16Array([257]);
		return { map, set, sealed, frozen, hidden, params, view, buffer: view.buffer };
	}
	const op = {
		...atomic('fidelity', [], () => null),
		advance: (_input, params, previous) => {
			if (!previous) return { status: 'paused', continuation: state(params), stepsUsed: 1 };
			const { map, set, sealed, frozen, hidden, view, buffer } = previous;
			const descriptor = Object.getOwnPropertyDescriptor(hidden, 'hidden');
			expect(map.meta).toBe(7);
			expect(set.meta).toBe(8);
			expect(set.has(map)).toBe(true);
			expect(Object.isFrozen(frozen)).toBe(true);
			expect(Object.isSealed(sealed)).toBe(true);
			const expected = { value: frozen, writable: false, enumerable: false, configurable: true };
			expect(descriptor).toEqual(expected);
			expect(descriptor?.value).toBe(frozen);
			expect(view[0]).toBe(257);
			expect(view.buffer).toBe(buffer);
			return { status: 'complete', output: previous.params === params, stepsUsed: 1 };
		}
	} satisfies Op<undefined, boolean | null, object, string, ReturnType<typeof state>>;
	const graph = { ...graphFor([op.id]), nodes: [{ id: '0', op: op.id, params: { count: 2 } }] };
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const saved = portable(evaluator.advanceGraph(graph, budget));
	const result = evaluator.advanceGraph(graph, budget, {}, saved);
	expect(completed(result).outputs.out).toBe(true);
});

test('portable slices restore keyed streams without replaying prior steps', () => {
	const steps = 5;
	const visited: number[] = [];
	const inputs = [{ name: 'start', kind: 'number' }];
	const outputs = [
		{ name: 'samples', kind: 'number-list' },
		{ name: 'summary', kind: 'number' }
	];
	const walk = {
		id: 'walk',
		version: '2',
		ports: { inputs: ['start'], outputs: ['samples', 'summary'] },
		portSpecs: { inputs, outputs },
		run: () => ({ ok: false, code: 'direct', message: 'Use the graph driver' }),
		advance(input, _params, previous, budget, context) {
			expect(context.runKey.generatorVersion).toBe('2');
			const samples = [...(previous ?? [])];
			const geometry = context.deriveRandom('geometry');
			expect(context.deriveRandom('geometry')).toBe(geometry);
			const detail = context.deriveRandom('detail');
			const stepsUsed = Math.min(steps - samples.length, budget.sliceSteps);
			for (let i = 0; i < stepsUsed; i++) {
				visited.push(samples.length);
				samples.push(input + geometry.number() + detail.number());
			}
			if (samples.length < steps) return { status: 'paused', continuation: samples, stepsUsed };
			return {
				status: 'complete',
				output: { samples, summary: samples.reduce((a, b) => a + b, 0) },
				stepsUsed
			};
		}
	} satisfies Op<number, { samples: number[]; summary: number }, undefined, 'direct', number[]>;
	const ops = createOpRegistry([add, walk]);
	const graph: GraphDoc = {
		...doc,
		nodes: [doc.nodes[0], { id: 'walk', op: 'walk' }, doc.nodes[1]],
		edges: [
			{ id: 'start', from: { node: 'a', port: 'sum' }, to: { node: 'walk', port: 'start' } },
			{ id: 'summary', from: { node: 'walk', port: 'summary' }, to: { node: 'b', port: 'number' } }
		],
		outputs: { ...doc.outputs, samples: { node: 'walk', port: 'samples' } }
	};
	const options = { seed: -7, inputs: { initial: { revision: 'test', value: 2 } } };
	let checkpoint: GraphContinuation | undefined;
	const evaluator = createGraphEvaluator(ops);
	const budget = { stepLimit: 7, sliceSteps: 2 };
	const active = portable(evaluator.advanceGraph(graph, budget, options));
	const state: ActiveNode | undefined = active.active;
	expect(state?.stepsUsed).toBe(1);
	const changedSeed = { ...options, seed: 3 };
	const invalid = { status: 'error', code: 'invalid-continuation' };
	const edits = [
		{ format: 'dataflow-continuation/5' },
		{ cursor: 9 },
		{ stepsUsed: -1 },
		{ active: { ...state, state: null } }
	];
	for (const edit of edits) {
		const changed = { ...active, ...edit } as GraphContinuation;
		expect(evaluator.advanceGraph(graph, budget, options, changed)).toMatchObject(invalid);
	}
	expect(evaluator.advanceGraph(graph, budget, changedSeed, active)).toMatchObject(invalid);
	visited.length = 0;
	const statuses = ['paused', 'paused', 'budget-exhausted', ...Array(3).fill('paused'), 'complete'];
	for (const [index, status] of statuses.entries()) {
		const fresh = createGraphEvaluator(ops);
		const limit = index < 3 ? 3 : 7;
		const slice = { stepLimit: limit, sliceSteps: 1 };
		const result = fresh.advanceGraph(graph, slice, options, checkpoint);
		expect(result).toMatchObject({ status, stepsUsed: 1 });
		if (result.status === 'error') throw new Error(result.message);
		if (result.status !== 'complete') {
			checkpoint = JSON.parse(JSON.stringify(result.continuation));
			continue;
		}
		expect(visited).toEqual([0, 1, 2, 3, 4]);
		const cold = createGraphEvaluator(ops).evaluateGraph(graph, options);
		expect(cold).toEqual({ ok: true, value: result.output });
		const root = Random.create({ seed: options.seed });
		const a = root.derive(encodeKey(['walk', 'geometry']));
		const b = root.derive(encodeKey(['walk', 'detail']));
		expect(result.output.outputs.samples).toEqual(
			Array.from({ length: steps }, () => 5 + a.number() + b.number())
		);
	}
});

test('zero-step exhaustion suspends bounded runs and is a declared unbounded failure', () => {
	const op = {
		...atomic('pair', [], () => 2),
		advance: (_input, _params, state, { sliceSteps }) => {
			if (sliceSteps < 2 || state === undefined)
				return { status: 'budget-exhausted', continuation: 'start', stepsUsed: 0 };
			expect(state).toBe('start');
			return { status: 'complete', output: 2, stepsUsed: 2 };
		}
	} satisfies Op<undefined, number, undefined, string, 'start'>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const graph = graphFor([op.id]);
	expect(evaluator.evaluateGraph(graph)).toMatchObject({ ok: false, code: 'budget-exhausted' });
	const result = evaluator.advanceGraph(graph, budget);
	if (result.status !== 'budget-exhausted') throw new Error('Expected operation exhaustion');
	expect(result.stepsUsed).toBe(0);
	const checkpoint = JSON.parse(JSON.stringify(result.continuation));
	expect(
		evaluator.advanceGraph(graph, { stepLimit: 2, sliceSteps: 2 }, {}, checkpoint)
	).toMatchObject({ status: 'complete', stepsUsed: 2, output: { outputs: { out: 2 } } });
});

test('25,000-deep values survive detachment, checkpointing and document round trips', () => {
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
	const { graph, evaluator, resume } = valueCheckpoint(chain, count);
	for (let i = 0; i < 2; i++) {
		const result = evaluator.evaluateGraph(graph);
		if (!result.ok) throw new Error(result.message);
		expect(result.value.outputs.out).toBe(depth);
		expect(count(result.value.nodes['0'] as Chain)).toBe(depth);
	}
	const result = resume();
	expect(result.outputs.out).toBe(depth);
	expect(count(result.nodes['0'] as Chain)).toBe(depth);
	const deepGraph = { ...graph, nodes: [{ ...graph.nodes[0], params: chain() }, graph.nodes[1]] };
	const parsed = readGraphDoc(JSON.parse(encodeGraphDoc(deepGraph)));
	if (!parsed.ok) throw new Error(parsed.message);
	expect(count(parsed.value.nodes[0].params as Chain)).toBe(depth);
});

test('checkpoint fingerprints ignore positions but reject binding revision changes', () => {
	const evaluator = createGraphEvaluator(createOpRegistry([add]));
	const options = { inputs: { initial: { revision: 'fixed', value: 2 } } };
	const saved = portable(evaluator.advanceGraph(doc, budget, options));
	const moved = {
		...doc,
		nodes: doc.nodes.map((node) => ({ ...node, position: { x: 70, y: -3 } }))
	};
	expect(saved.fingerprint).toMatch(/^[a-f0-9]{64}$/);
	const resumed = evaluator.advanceGraph(moved, budget, options, saved);
	expect(completed(resumed).outputs.sum).toBe(10);
	const changed = { inputs: { initial: { revision: 'changed', value: 2 } } };
	const result = evaluator.advanceGraph(doc, budget, changed, saved);
	expect(result).toMatchObject({ status: 'error', code: 'invalid-continuation' });
});
