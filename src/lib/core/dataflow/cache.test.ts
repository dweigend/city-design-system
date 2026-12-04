import { expect, test } from 'bun:test';
import { defaults } from '../../../config/dataflow';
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

test('changing a plain output from either a cache miss or a hit leaves the cached value intact', () => {
	const { evaluate, cold } = graphFixture(() => ({ n: 1 }));
	evaluate().n = 99;
	const hit = evaluate();
	expect(hit).toEqual(cold());
	hit.n = 50;
	expect(evaluate()).toEqual(cold());
});

test('changing cached collections or typed arrays leaves the next run equal to a fresh evaluator', () => {
	const { evaluate, cold } = graphFixture(() => {
		const key = { n: 1 };
		return { key, map: new Map([[key, 17]]), set: new Set([key]), bytes: new Uint8Array([5]) };
	});
	const output = evaluate();
	output.map.set(output.key, 99);
	output.set.clear();
	output.bytes[0] = 0;
	const hit = evaluate();
	expect(hit).toEqual(cold());
	expect(hit.map.get(hit.key)).toBe(17);
	expect(hit.set.has(hit.key)).toBe(true);
});

test('a failed revision leaves the last successful revision cached', () => {
	const calls: string[] = [];
	const op = {
		id: 'value',
		ports: { inputs: [], outputs: ['value'] },
		run: (_input, { revision }) => {
			calls.push(revision);
			return revision === 'A'
				? { ok: true, value: revision }
				: { ok: false, code: 'rejected', message: 'Rejected revision' };
		}
	} satisfies Op<undefined, string, { revision: string }>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const evaluate = (revision: string) =>
		evaluator.evaluateGraph({
			format: 'dataflow/1',
			nodes: [{ id: 'value', op: op.id, params: { revision } }],
			edges: [],
			outputs: { value: { node: 'value', port: 'value' } }
		});
	const first = evaluate('A');
	expect(evaluate('B')).toMatchObject({ ok: false, code: 'rejected', nodeId: 'value' });
	expect(evaluate('A')).toEqual(first);
	expect(calls).toEqual(['A', 'B']);
});

test('a successful revisit retains the revision and evicts the least recently used one', () => {
	const calls: number[] = [];
	const op = {
		id: 'value',
		ports: { inputs: [], outputs: ['value'] },
		run: (_input, { revision }) => {
			calls.push(revision);
			return { ok: true, value: { revision } };
		}
	} satisfies Op<undefined, { revision: number }, { revision: number }>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const evaluate = (revision: number) =>
		evaluator.evaluateGraph({
			format: 'dataflow/1',
			nodes: [{ id: 'value', op: op.id, params: { revision } }],
			edges: [],
			outputs: { value: { node: 'value', port: 'value' } }
		});
	const limit = defaults.nodeCacheRevisions;
	for (let revision = 0; revision < limit; revision++) evaluate(revision);
	const first = evaluate(0);
	if (!first.ok) throw new Error(first.message);
	(first.value.outputs.value as { revision: number }).revision = -1;
	evaluate(limit);
	expect(evaluate(0)).toMatchObject({ ok: true, value: { outputs: { value: { revision: 0 } } } });
	evaluate(1);
	expect(calls).toEqual([...Array.from({ length: limit + 1 }, (_, revision) => revision), 1]);
});

test('producer mutations after evaluation cannot change the cache', () => {
	const value = {
		list: [1],
		map: new Map([['k', 2]]),
		set: new Set([3]),
		bytes: new Uint8Array([4])
	};
	const { evaluate } = graphFixture(() => value);
	evaluate();
	value.list[0] = 9;
	value.map.set('k', 9);
	value.set.add(9);
	value.bytes[0] = 9;
	expect(evaluate()).toEqual({
		list: [1],
		map: new Map([['k', 2]]),
		set: new Set([3]),
		bytes: new Uint8Array([4])
	});
});

test('a closure-bearing object that owns a mutable Map cannot corrupt subsequent evaluations', () => {
	const { evaluate } = graphFixture(() => {
		const map = new Map([['k', 17]]);
		return { map, get: (key: string) => map.get(key) };
	});
	const first = evaluate();
	expect(first.get('k')).toBe(17);
	first.map.clear();
	const second = evaluate();
	expect(second.map.size).toBe(1);
	expect(second.get('k')).toBe(17);
});

test('cache copies collection own descriptors and extensibility without breaking aliases', () => {
	const map = new Map<string, object>();
	const row = { n: 1 };
	map.set('row', row);
	Object.defineProperty(map, 'meta', {
		value: row,
		enumerable: false,
		configurable: true,
		writable: false
	});
	Object.preventExtensions(map);
	const set = Object.assign(new Set([row]), { meta: 7 });
	const { evaluate } = graphFixture(() => ({ map, set, row }));
	evaluate();
	row.n = 99;
	const next = evaluate();
	expect(next.row.n).toBe(1);
	expect(next.map.get('row')).toBe(next.row);
	expect(next.set.has(next.row)).toBe(true);
	expect(next.set.meta).toBe(7);
	expect(Object.isExtensible(next.map)).toBe(false);
	expect(Object.getOwnPropertyDescriptor(next.map, 'meta')).toEqual({
		value: next.row,
		enumerable: false,
		configurable: true,
		writable: false
	});
});

test('a detached sparse array keeps its holes, length descriptor and own keys', () => {
	const key = Symbol('alias');
	const row = { n: 8 };
	const list = Array(3) as unknown[];
	list[2] = row;
	Object.defineProperty(list, key, { value: row, enumerable: true });
	Object.defineProperty(list, 'length', { writable: false });
	const { evaluate } = graphFixture(() => list);

	for (const result of [evaluate(), evaluate()]) {
		expect(result).not.toBe(list);
		expect(Reflect.ownKeys(result)).toEqual(['2', 'length', key]);
		expect(Object.getOwnPropertyDescriptor(result, 'length')?.writable).toBe(false);
		expect(Object.getOwnPropertyDescriptor(result, key)?.value).toBe(result[2]);
		expect(result[2]).not.toBe(row);
	}
});
