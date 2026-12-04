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

test('closure-backed rows remain identical and frozen through cache reads', () => {
	const { evaluate } = graphFixture(() => {
		const rows = [{ n: 1 }];
		return { rows, get: () => rows[0] };
	});
	const value = evaluate();
	expect(value.get()).toBe(value.rows[0]);
	expect(() => {
		value.get().n = 5;
	}).toThrow(TypeError);
	const hit = evaluate();
	expect(hit.get()).toBe(hit.rows[0]);
	expect(hit.get().n).toBe(1);
});
