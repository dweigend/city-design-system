import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type GraphDoc, type Op } from './index';

function graphFixture<T>(createValue: () => T) {
	const op = {
		id: 'value',
		ports: { inputs: [], outputs: ['value'] },
		run: () => ({ ok: true, value: createValue() })
	} satisfies Op<undefined, T, undefined>;
	const registry = createOpRegistry([op]);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'value', op: op.id }],
		edges: [],
		outputs: { value: { node: 'value', port: 'value' } }
	};
	const evaluator = createGraphEvaluator(registry);
	function evaluate(instance = evaluator) {
		const result = instance.evaluateGraph(doc);
		if (!result.ok) throw new Error(result.message);
		expect(result.value.nodes.value).toBe(result.value.outputs.value);
		return result.value.outputs.value as T;
	}
	return { evaluate, cold: () => evaluate(createGraphEvaluator(registry)) };
}

test('closures retain identity and are recomputed without freezing producer state', () => {
	const { evaluate } = graphFixture(() => {
		const rows = [{ n: 1 }];
		return { rows, get: () => rows[0] };
	});
	const value = evaluate();
	expect(value.get()).toBe(value.rows[0]);
	value.get().n = 77;
	expect(Object.isFrozen(value.rows[0])).toBe(false);
	const hit = evaluate();
	expect(hit.get()).toBe(hit.rows[0]);
	expect(hit.get().n).toBe(1);
});

test('a cache hit preserves cross-node identity when a downstream closure captures an upstream value', () => {
	const make = {
		id: 'make',
		ports: { inputs: [], outputs: ['x'] },
		run: () => ({ ok: true as const, value: { n: 1 } })
	} satisfies Op<undefined, { n: number }, undefined>;
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['x'], outputs: ['view'] },
		run: (x: { n: number }) => ({ ok: true as const, value: { rows: [x], get: () => x } })
	} satisfies Op<{ n: number }, { rows: { n: number }[]; get: () => { n: number } }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([make, wrap]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'a', op: 'make' },
			{ id: 'b', op: 'wrap' }
		],
		edges: [{ id: 'e1', from: { node: 'a', port: 'x' }, to: { node: 'b', port: 'x' } }],
		outputs: {
			a: { node: 'a', port: 'x' },
			b: { node: 'b', port: 'view' }
		}
	};
	for (let i = 0; i < 2; i++) {
		const result = evaluator.evaluateGraph(doc);
		if (!result.ok) throw new Error(result.message);
		const a = result.value.outputs.a as { n: number };
		const b = result.value.outputs.b as { rows: { n: number }[]; get: () => { n: number } };
		expect(b.get()).toBe(a);
		expect(b.rows[0]).toBe(a);
	}
});

test('closure outputs do not freeze caller-owned external inputs', () => {
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['row'], outputs: ['view'] },
		run: (row: { n: number }) => ({ ok: true as const, value: { rows: [row], get: () => row } })
	} satisfies Op<{ n: number }, { rows: { n: number }[]; get: () => { n: number } }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([wrap]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		inputs: [{ id: 'row', to: { node: 'b', port: 'row' } }],
		nodes: [{ id: 'b', op: 'wrap' }],
		edges: [],
		outputs: { b: { node: 'b', port: 'view' } }
	};
	const row = { n: 1 };
	const result = evaluator.evaluateGraph(doc, {
		inputs: { row: { revision: 'r1', value: row } }
	});
	if (!result.ok) throw new Error(result.message);
	expect(Object.isFrozen(row)).toBe(false);
	expect(Reflect.set(row, 'n', 2)).toBe(true);
	expect(row.n).toBe(2);
});

test('Date and custom class outputs are evaluated afresh', () => {
	class Box {
		n = 1;
	}
	let calls = 0;
	const { evaluate } = graphFixture(() => {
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

test('returning a closure beside shared module data leaves both objects unfrozen', () => {
	const shared = { n: 1 };
	const { evaluate } = graphFixture(() => ({ f: () => shared.n, shared }));
	const result = evaluate();
	expect(result.shared).toBe(shared);
	expect(Object.isFrozen(shared)).toBe(false);
	expect(Object.isFrozen(result)).toBe(false);
});

test('a closure mutating captured plain data cannot change caller inputs or the next run', () => {
	const op = {
		id: 'wrap',
		ports: { inputs: ['x'], outputs: ['out'] },
		run: (x) => ({ ok: true, value: { map: x.map, get: () => x.row } })
	} satisfies Op<{ map: Map<string, number>; row: { n: number } }, unknown, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'a', op: op.id }],
		edges: [],
		inputs: [{ id: 'x', to: { node: 'a', port: 'x' } }],
		outputs: { out: { node: 'a', port: 'out' } }
	};
	const value = { map: new Map([['k', 1]]), row: { n: 1 } };
	const options = { inputs: { x: { revision: '1', value } } };
	const first = evaluator.evaluateGraph(doc, options);
	if (!first.ok) throw new Error(first.message);
	const out = first.value.outputs.out as { map: Map<string, number>; get: () => { n: number } };
	out.get().n = 77;
	out.map.clear();
	const second = evaluator.evaluateGraph(doc, options);
	if (!second.ok) throw new Error(second.message);
	const next = second.value.outputs.out as typeof out;
	expect(next.get().n).toBe(1);
	expect(next.map.size).toBe(1);
	expect(value.row.n).toBe(1);
	expect(value.map.size).toBe(1);
});
