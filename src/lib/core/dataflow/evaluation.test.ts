import { expect, test } from 'bun:test';
import { defaults } from '../../../config/dataflow';
import { add, doc } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	resolveGraph,
	type GraphContinuation,
	type GraphDoc,
	type GraphEvaluation,
	type Result,
	type Op
} from './index';

function output(result: Result<GraphEvaluation>) {
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

function sourceOp<T, P = undefined>(create: (params: P) => T) {
	return {
		id: 'value',
		ports: { inputs: [], outputs: ['value'] },
		run: (_input, params) => ({ ok: true, value: create(params) })
	} satisfies Op<undefined, T, P>;
}

function valueGraph(params?: unknown, id = 'value'): GraphDoc {
	return {
		format: 'dataflow/1',
		nodes: [{ id, op: 'value', ...(params === undefined ? {} : { params }) }],
		edges: [],
		outputs: { value: { node: id, port: 'value' } }
	};
}

function connectValue(op: string, port: string): GraphDoc {
	const graph = valueGraph(undefined, 'b');
	const nodes = [
		{ id: 'a', op: 'value' },
		{ id: 'b', op }
	];
	const edge = { id: 'link', from: { node: 'a', port: 'value' }, to: { node: 'b', port } };
	return { ...graph, nodes, edges: [edge] };
}

function outputFixture<T>(create: () => T) {
	const evaluator = createGraphEvaluator(createOpRegistry([sourceOp(create)]));
	return () => {
		const { nodes, outputs } = output(evaluator.evaluateGraph(valueGraph()));
		expect(nodes.value).toBe(outputs.value);
		return outputs.value as T;
	};
}

function addEdge(from: string, to: string, port = 'value') {
	return { id: to, from: { node: from, port }, to: { node: to, port: 'number' } };
}

const orderRegistry = createOpRegistry([sourceOp(() => 1), add]);

test('the smallest ready UTF-16 node wins after each step across both array permutations', () => {
	const roots = ['ä', 'E'].map((id) => ({ id, op: 'value' }));
	const nodes = [
		...roots,
		{ id: 'A', op: 'add', params: { by: 4 } },
		{ id: 'a', op: 'add', params: { by: 9 } }
	];
	const edges = [addEdge('E', 'A'), addEdge('ä', 'a')];
	const outputs = { low: { node: 'A', port: 'sum' }, high: { node: 'a', port: 'sum' } };
	const graph: GraphDoc = { format: 'dataflow/1', nodes, edges, outputs };
	const reversed = { ...graph, edges: [...edges].reverse(), nodes: [...nodes].reverse() };
	for (const input of [graph, reversed]) {
		const result = createGraphEvaluator(orderRegistry).evaluateGraph(input);
		expect(output(result)).toEqual({
			outputs: { low: 5, high: 10 },
			nodes: { E: 1, A: 5, ä: 1, a: 10 },
			order: ['E', 'A', 'ä', 'a']
		});
	}
});

test('a 2,000-node ready set resolves in UTF-16 order after the root opens it', () => {
	const leaves = Array.from({ length: 2_000 }, (_, i) => String(i));
	const nodes = leaves.map((id) => ({ id, op: 'add', params: { by: 1 } }));
	const graph = {
		...valueGraph(undefined, 'root'),
		nodes: [{ id: 'root', op: 'value' }, ...nodes],
		edges: leaves.map((id) => addEdge('root', id)),
		outputs: {}
	};
	expect(resolveGraph(graph, orderRegistry)).toEqual({
		ok: true,
		value: ['root', ...leaves.sort()]
	});
});

test('prototype names in nodes, parameters and outputs are ordinary own data', () => {
	const op = sourceOp((params: unknown) => params);
	const params: unknown = JSON.parse(
		'{"__proto__":{"polluted":true},"constructor":7,"toString":8}'
	);
	const ids = ['__proto__', 'constructor', 'toString'];
	const result = createGraphEvaluator(createOpRegistry([op])).evaluateGraph({
		format: 'dataflow/1',
		nodes: ids.map((id) => ({ id, op: op.id, params })),
		edges: [],
		outputs: Object.fromEntries(ids.map((node) => [node, { node, port: 'value' }]))
	});
	if (!result.ok) throw new Error(result.message);
	for (const id of ids) {
		expect(Object.hasOwn(result.value.outputs, id)).toBe(true);
		expect(Object.hasOwn(result.value.nodes, id)).toBe(true);
		const value = result.value.outputs[id] as Record<string, unknown>;
		expect(Object.hasOwn(value, '__proto__')).toBe(true);
		expect(value.__proto__).toEqual({ polluted: true });
	}
	expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
});

test('only affected revisions rerun and incremental results equal a cold run', () => {
	const calls: string[] = [];
	const op = {
		...add,
		runWithContext(input, params, { runKey }) {
			calls.push(runKey.nodeId);
			return this.run(input, params);
		}
	} satisfies Op<number, number, { by: number; label?: string }>;
	const ops = createOpRegistry([op]);
	const evaluator = createGraphEvaluator(ops);
	const options = { inputs: { initial: { revision: 'r1', value: 2 } }, seed: -1 };
	const sum = (graph: GraphDoc, settings = options) =>
		output(evaluator.evaluateGraph(graph, settings)).outputs.sum;
	expect(sum(doc)).toBe(10);
	const [first, last] = doc.nodes;
	const changed = { ...doc, nodes: [first, { ...last, params: { by: 6, label: 'b' } }] };
	const permuted = { ...doc, nodes: [{ ...last, params: { label: 'b', by: 6 } }, first] };
	const incremental = evaluator.evaluateGraph(changed, options);
	expect(evaluator.evaluateGraph(permuted, { ...options, seed: 0xffffffff })).toEqual(incremental);
	expect(calls).toEqual(['a', 'b', 'b']);
	expect(createGraphEvaluator(ops).evaluateGraph(changed, options)).toEqual(incremental);
	expect(calls.splice(0)).toEqual(['a', 'b', 'b', 'a', 'b']);
	const revised = { ...options, inputs: { initial: { revision: 'r2', value: 3 } } };
	expect(sum(changed, revised)).toBe(12);
	expect(calls.splice(0)).toEqual(['a', 'b']);
	const rebound = { ...changed, inputs: [{ ...doc.inputs[0], id: 'alternate' }] };
	const reboundOptions = { ...options, inputs: { alternate: { revision: 'r2', value: 4 } } };
	expect(output(evaluator.evaluateGraph(rebound, reboundOptions)).outputs.sum).toBe(13);
	expect(calls).toEqual(['a', 'b']);
});

test('run keys hash canonical UTF-8 data and stay compact down a 100-node chain', () => {
	const revisions: string[] = [];
	const source = {
		...sourceOp<number, unknown>(() => 0),
		id: 'source',
		runWithContext(input, params, { runKey }) {
			revisions.push(runKey.inputRevision);
			return this.run(input, params);
		}
	} satisfies Op<undefined, number, unknown>;
	const increment = {
		...add,
		runWithContext(input, params, { runKey }) {
			revisions.push(runKey.inputRevision);
			return this.run(input, params);
		}
	} satisfies Op<number, number, { by: number }>;
	const length = 100;
	const chain = Array.from({ length }, (_, i) => ({ id: String(i), op: 'add', params: { by: 1 } }));
	const chainEdges = chain.slice(1).map(({ id }, index) => addEdge(String(index), id, 'sum'));
	const graph: GraphDoc = {
		...valueGraph(),
		nodes: [{ id: '水', op: source.id, params: { word: 'München' } }, ...chain],
		edges: [addEdge('水', '0'), ...chainEdges],
		outputs: { end: { node: String(length - 1), port: 'sum' } }
	};
	const evaluator = createGraphEvaluator(createOpRegistry([source, increment]));
	expect(output(evaluator.evaluateGraph(graph, { seed: 7 })).outputs.end).toBe(length);
	const payload =
		'{"generatorVersion":"1","node":"水","op":"source","params":{"word":"München"},"seed":7,"writers":[]}';
	expect(revisions[0]).toBe(new Bun.CryptoHasher('sha256').update(payload).digest('hex'));
	expect(revisions).toHaveLength(length + 1);
	for (const revision of revisions) expect(revision).toMatch(/^[\da-f]{64}$/);
});

test('a failed revision keeps warm entries and a successful revisit changes LRU order', () => {
	const calls: number[] = [];
	const op = {
		id: 'value',
		ports: { inputs: [], outputs: ['value'] },
		run: (_input, { revision }) => {
			calls.push(revision);
			if (revision < 0) return { ok: false, code: 'rejected', message: 'Rejected revision' };
			return { ok: true, value: { revision } };
		}
	} satisfies Op<undefined, { revision: number }, { revision: number }>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const evaluate = (revision: number) => evaluator.evaluateGraph(valueGraph({ revision }));
	const limit = defaults.nodeCacheRevisions;
	for (let revision = 0; revision < limit; revision++) evaluate(revision);
	expect(evaluate(-1)).toMatchObject({ ok: false, code: 'rejected', nodeId: 'value' });
	const first = output(evaluate(0)).outputs.value as { revision: number };
	first.revision = -1;
	evaluate(limit);
	expect(evaluate(0)).toMatchObject({ ok: true, value: { outputs: { value: { revision: 0 } } } });
	evaluate(1);
	const initial = Array.from({ length: limit }, (_, revision) => revision);
	expect(calls).toEqual([...initial, -1, limit, 1]);
});

test('detached values keep aliases, collection descriptors and sparse array holes', () => {
	const alias = Symbol('alias');
	function create() {
		const row = { n: 1 };
		const list = Array(3) as unknown[];
		list[2] = row;
		Object.defineProperty(list, alias, { value: row, enumerable: true });
		Object.defineProperty(list, 'length', { writable: false });
		const map = new Map<unknown, unknown>([
			[row, 17],
			['row', row]
		]);
		Object.defineProperty(map, 'meta', { value: row, configurable: true });
		Object.preventExtensions(map);
		const set = Object.assign(new Set([row]), { meta: 7 });
		return { row, list, map, set, bytes: new Uint8Array([5]) };
	}
	function mutate({ row, list, map, set, bytes }: ReturnType<typeof create>) {
		row.n = 99;
		list[2] = null;
		map.set(row, 99);
		map.set('row', null);
		set.clear();
		bytes[0] = 0;
	}
	const producer = create();
	const evaluate = outputFixture(() => producer);
	const cold = outputFixture(create)();
	for (let run = 0; run < 2; run++) {
		const value = evaluate();
		const { row, list, map, set } = value;
		const descriptor = Object.getOwnPropertyDescriptor(map, 'meta');
		expect(value).toEqual(cold);
		expect(list).not.toBe(producer.list);
		expect(row).not.toBe(producer.row);
		expect(list[2]).toBe(row);
		expect(Reflect.ownKeys(list)).toEqual(['2', 'length', alias]);
		expect(Object.getOwnPropertyDescriptor(list, 'length')?.writable).toBe(false);
		expect(Object.getOwnPropertyDescriptor(list, alias)?.value).toBe(row);
		expect(descriptor).toEqual({
			value: row,
			enumerable: false,
			configurable: true,
			writable: false
		});
		expect(descriptor?.value).toBe(row);
		expect(map.get(row)).toBe(17);
		expect(map.get('row')).toBe(row);
		expect(set.has(row)).toBe(true);
		expect(set.meta).toBe(7);
		expect(Object.isExtensible(map)).toBe(false);
		mutate(value);
		if (run === 0) mutate(producer);
	}
	expect(evaluate()).toEqual(cold);
});

test('Date and custom class outputs are evaluated afresh', () => {
	class Box {
		n = 1;
	}
	let calls = 0;
	const evaluate = outputFixture(() => {
		calls++;
		return { date: new Date(17), box: new Box() };
	});
	const first = evaluate();
	first.date.setTime(88);
	first.box.n = 99;
	const next = evaluate();
	expect(next.date.getTime()).toBe(17);
	expect(next.box).toBeInstanceOf(Box);
	expect(next.box.n).toBe(1);
	expect(calls).toBe(2);
});

test('opaque closure outputs stay live but are recomputed after mutation', () => {
	const shared = { n: 1 };
	const evaluate = outputFixture(() => {
		const row = { n: shared.n };
		const map = new Map([['k', row]]);
		return { map, rows: [row], get: () => map.get('k'), shared };
	});
	const first = evaluate();
	expect(first.shared).toBe(shared);
	for (const value of [first, shared, first.rows[0]]) expect(Object.isFrozen(value)).toBe(false);
	expect(first.get()).toBe(first.rows[0]);
	first.rows[0].n = 77;
	first.map.clear();
	const next = evaluate();
	expect(next.get()).toBe(next.rows[0]);
	expect(next.get()?.n).toBe(1);
	expect(next.map.size).toBe(1);
});

test('closures keep upstream aliases on hits and detach caller inputs', () => {
	const external = { map: new Map([['k', 1]]), row: { n: 1 } };
	type Value = typeof external;
	const make = sourceOp(() => ({ map: new Map([['k', 1]]), row: { n: 1 } }));
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['value'], outputs: ['value'] },
		run: (x) => ({ ok: true, value: { map: x.map, rows: [x.row], get: () => x.row } })
	} satisfies Op<Value, unknown, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([make, wrap]));
	const wrapped = { ...valueGraph(undefined, 'b'), nodes: [{ id: 'b', op: wrap.id }] };
	const chain = connectValue(wrap.id, 'value');
	const outputs = { ...chain.outputs, source: { node: 'a', port: 'value' } };
	const linked = { ...chain, outputs };
	const bound = { ...wrapped, inputs: [{ id: 'x', to: { node: 'b', port: 'value' } }] };
	const options = { inputs: { x: { revision: '1', value: external } } };
	for (let run = 0; run < 2; run++) {
		const fromEdge = output(evaluator.evaluateGraph(linked)).outputs;
		const fromInput = output(evaluator.evaluateGraph(bound, options)).outputs;
		type View = { map: Value['map']; rows: Value['row'][]; get: () => Value['row'] };
		expect((fromEdge.value as View).get()).toBe((fromEdge.source as Value).row);
		for (const value of [fromEdge.value, fromInput.value] as View[]) {
			expect(value.get()).toBe(value.rows[0]);
			expect(value.get().n).toBe(1);
			expect(value.map.size).toBe(1);
			value.get().n = 77;
			value.map.clear();
		}
	}
	expect(external.row.n).toBe(1);
	expect(external.map.size).toBe(1);
	expect(Object.isFrozen(external.row)).toBe(false);
	expect(Reflect.set(external.row, 'n', 2)).toBe(true);
	expect(external.row.n).toBe(2);
});

test('a warm iterative node obeys smaller budgets across voluntary pauses', () => {
	let calls = 0;
	const op = {
		...sourceOp(() => 5),
		advance: (_input, _params, state) => {
			calls++;
			const next = (state ?? 0) + 1;
			return next === 5
				? { status: 'complete', output: next, stepsUsed: 1 }
				: { status: 'paused', continuation: next, stepsUsed: 1 };
		}
	} satisfies Op<undefined, number, undefined, string, number>;
	const doc = valueGraph();
	const registry = createOpRegistry([op]);
	const warm = createGraphEvaluator(registry);
	expect(output(warm.evaluateGraph(doc)).outputs.value).toBe(5);
	for (const steps of [2, 3]) {
		const budget = { stepLimit: steps, sliceSteps: steps };
		const cold = createGraphEvaluator(registry).advanceGraph(doc, budget);
		expect(cold).toMatchObject({ status: 'budget-exhausted', stepsUsed: steps });
		expect(warm.advanceGraph(doc, budget)).toEqual(cold);
	}
	const before = calls;
	const complete = warm.advanceGraph(doc, { stepLimit: 5, sliceSteps: 5 });
	if (complete.status !== 'complete') throw new Error('Expected completed run');
	expect(complete.stepsUsed).toBe(5);
	expect(complete.output.outputs.value).toBe(5);
	expect(calls).toBe(before);
});

test('resumed nodes populate and hit the evaluator cache and rebind upstream aliases', () => {
	let calls = 0;
	const source = sourceOp(() => ({ n: 17 }));
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['in'], outputs: ['out'] },
		run: (row) => {
			calls++;
			return { ok: true, value: { row } };
		}
	} satisfies Op<{ n: number }, { row: { n: number } }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([source, wrap]));
	const doc = { ...connectValue(wrap.id, 'in'), outputs: {} };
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
