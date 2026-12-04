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

test('a nested closure keeps identity with sibling records and freezes them against cache mutation', () => {
	const { evaluate } = graphFixture(() => {
		const row = { n: 1 };
		return { row, view: { get: () => row } };
	});
	const first = evaluate();
	expect(first.view.get()).toBe(first.row);
	expect(() => {
		first.view.get().n = 99;
	}).toThrow(TypeError);
	const second = evaluate();
	expect(second.view.get()).toBe(second.row);
	expect(second.row.n).toBe(1);
	expect(second.view.get().n).toBe(1);
});

test('a closure holding only a captured input recomputes when a different input object is supplied', () => {
	const hold = {
		id: 'hold',
		ports: { inputs: ['x'], outputs: ['view'] },
		run: (x: { n: number }) => ({ ok: true as const, value: { get: () => x } })
	} satisfies Op<{ n: number }, { get: () => { n: number } }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([hold]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		inputs: [{ id: 'x', to: { node: 'h', port: 'x' } }],
		nodes: [{ id: 'h', op: 'hold' }],
		edges: [],
		outputs: { view: { node: 'h', port: 'view' } }
	};
	const x1 = { n: 1 };
	const x2 = { n: 2 };
	const first = evaluator.evaluateGraph(doc, { inputs: { x: { revision: 'r1', value: x1 } } });
	const second = evaluator.evaluateGraph(doc, { inputs: { x: { revision: 'r1', value: x2 } } });
	if (!first.ok || !second.ok) throw new Error('Expected evaluations to succeed');
	const firstValue = (first.value.outputs.view as { get: () => { n: number } }).get();
	const secondValue = (second.value.outputs.view as { get: () => { n: number } }).get();
	expect(firstValue).toEqual(x1);
	expect(secondValue).toEqual(x2);
	expect(secondValue).not.toBe(firstValue);
});

test('a nested closure over a sibling record containing a Map keeps identity and never corrupts the cache', () => {
	const { evaluate } = graphFixture(() => {
		const row = { map: new Map([['a', 1]]) };
		return { row, view: { get: () => row } };
	});
	const first = evaluate();
	expect(first.row).toBe(first.view.get());
	first.view.get().map.clear();
	const second = evaluate();
	expect(second.row).toBe(second.view.get());
	expect(second.row.map.size).toBe(1);
	expect(second.view.get().map.size).toBe(1);
});

test('a published sibling Map beside a closure cannot mutate the caller external input', () => {
	const op = {
		id: 'pass',
		ports: { inputs: ['x'], outputs: ['out'] },
		run: (x: Map<string, number>) => ({
			ok: true as const,
			value: { map: x, view: { get: () => 42 } }
		})
	} satisfies Op<
		Map<string, number>,
		{ map: Map<string, number>; view: { get: () => number } },
		undefined
	>;
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		inputs: [{ id: 'x', to: { node: 'p', port: 'x' } }],
		nodes: [{ id: 'p', op: 'pass' }],
		edges: [],
		outputs: { out: { node: 'p', port: 'out' } }
	};
	const x = new Map([['a', 1]]);
	const result = evaluator.evaluateGraph(doc, { inputs: { x: { revision: 'r1', value: x } } });
	if (!result.ok) throw new Error(result.message);
	const out = result.value.outputs.out as { map: Map<string, number>; view: { get: () => number } };
	expect(out.map).not.toBe(x);
	out.map.clear();
	expect(x.size).toBe(1);
});

test('external Map own properties, detached ArrayBuffers and identical closure inputs work cleanly', () => {
	let closureCalls = 0;
	const readUnit = {
		id: 'unit',
		ports: { inputs: ['x'], outputs: ['unit'] },
		run: (x: Map<string, number> & { unit?: string }) => ({ ok: true as const, value: x.unit })
	} satisfies Op<Map<string, number> & { unit?: string }, string | undefined, undefined>;
	const readBytes = {
		id: 'bytes',
		ports: { inputs: ['buf'], outputs: ['len'] },
		run: (buf: ArrayBuffer) => ({ ok: true as const, value: buf.byteLength })
	} satisfies Op<ArrayBuffer, number, undefined>;
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['x'], outputs: ['view'] },
		run: (x: { n: number }) => {
			closureCalls += 1;
			return { ok: true as const, value: { get: () => x.n } };
		}
	} satisfies Op<{ n: number }, { get: () => number }, undefined>;
	const evaluator = createGraphEvaluator(createOpRegistry([readUnit, readBytes, wrap]));

	const mapWithProp = Object.assign(new Map([['a', 1]]), { unit: 'm' });
	const unitResult = evaluator.evaluateGraph(
		{
			format: 'dataflow/1',
			inputs: [{ id: 'x', to: { node: 'u', port: 'x' } }],
			nodes: [{ id: 'u', op: 'unit' }],
			edges: [],
			outputs: { unit: { node: 'u', port: 'unit' } }
		},
		{ inputs: { x: { revision: 'r1', value: mapWithProp } } }
	);
	expect(unitResult).toMatchObject({ ok: true, value: { outputs: { unit: 'm' } } });

	const buffer = new ArrayBuffer(8);
	structuredClone(buffer, { transfer: [buffer] });
	const byteResult = evaluator.evaluateGraph(
		{
			format: 'dataflow/1',
			inputs: [{ id: 'buf', to: { node: 'b', port: 'buf' } }],
			nodes: [{ id: 'b', op: 'bytes' }],
			edges: [],
			outputs: { len: { node: 'b', port: 'len' } }
		},
		{ inputs: { buf: { revision: 'r1', value: buffer } } }
	);
	expect(byteResult).toMatchObject({ ok: true, value: { outputs: { len: 0 } } });

	const shared = { n: 1 };
	const closureDoc: GraphDoc = {
		format: 'dataflow/1',
		inputs: [{ id: 'x', to: { node: 'w', port: 'x' } }],
		nodes: [{ id: 'w', op: 'wrap' }],
		edges: [],
		outputs: { view: { node: 'w', port: 'view' } }
	};
	const first = evaluator.evaluateGraph(closureDoc, {
		inputs: { x: { revision: 'r1', value: shared } }
	});
	const second = evaluator.evaluateGraph(closureDoc, {
		inputs: { x: { revision: 'r1', value: shared } }
	});
	if (!first.ok || !second.ok) throw new Error('Expected closure runs to succeed');
	expect((first.value.outputs.view as { get: () => number }).get()).toBe(1);
	expect((second.value.outputs.view as { get: () => number }).get()).toBe(1);
	expect(closureCalls).toBe(1);
});

test('cross-node identity holds on cached pure external inputs, Map-attached closures and detached buffers stay isolated', () => {
	const pass = {
		id: 'pass',
		ports: { inputs: ['x'], outputs: ['out'] },
		run: (x: unknown) => ({ ok: true as const, value: x })
	} satisfies Op<unknown, unknown, undefined>;
	const wrap = {
		id: 'wrap',
		ports: { inputs: ['a'], outputs: ['view'] },
		run: (a: { n: number }) => ({ ok: true as const, value: { row: a, get: () => a } })
	} satisfies Op<{ n: number }, { row: { n: number }; get: () => { n: number } }, undefined>;
	const mapClosure = {
		id: 'map-closure',
		ports: { inputs: [], outputs: ['out'] },
		run: () => {
			const row = { n: 1 };
			return {
				ok: true as const,
				value: Object.assign(new Map([['k', 1]]), { row, get: () => row })
			};
		}
	} satisfies Op<
		undefined,
		Map<string, number> & { row: { n: number }; get: () => { n: number } },
		undefined
	>;
	const evaluator = createGraphEvaluator(createOpRegistry([pass, wrap, mapClosure]));

	const chainDoc: GraphDoc = {
		format: 'dataflow/1',
		inputs: [{ id: 'x', to: { node: 'a', port: 'x' } }],
		nodes: [
			{ id: 'a', op: 'pass' },
			{ id: 'b', op: 'wrap' }
		],
		edges: [{ id: 'e1', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'a' } }],
		outputs: {
			a: { node: 'a', port: 'out' },
			b: { node: 'b', port: 'view' }
		}
	};
	const x = { n: 1 };
	for (let i = 0; i < 2; i++) {
		const res = evaluator.evaluateGraph(chainDoc, { inputs: { x: { revision: 'r1', value: x } } });
		if (!res.ok) throw new Error(res.message);
		const a = res.value.outputs.a as { n: number };
		const b = res.value.outputs.b as { row: { n: number }; get: () => { n: number } };
		expect(b.get()).toBe(a);
		expect(b.row).toBe(a);
	}

	const mapDoc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'm', op: 'map-closure' }],
		edges: [],
		outputs: { out: { node: 'm', port: 'out' } }
	};
	const m1 = evaluator.evaluateGraph(mapDoc);
	if (!m1.ok) throw new Error(m1.message);
	const out1 = m1.value.outputs.out as Map<string, number> & {
		row: { n: number };
		get: () => { n: number };
	};
	expect(out1.get()).toBe(out1.row);
	expect(() => {
		out1.get().n = 99;
	}).toThrow(TypeError);
	const m2 = evaluator.evaluateGraph(mapDoc);
	if (!m2.ok) throw new Error(m2.message);
	const out2 = m2.value.outputs.out as typeof out1;
	expect(out2.get()).toBe(out2.row);
	expect(out2.get().n).toBe(1);
	expect(out2.row.n).toBe(1);

	const buf = new ArrayBuffer(4);
	const view = new Uint8Array(buf);
	structuredClone(buf, { transfer: [buf] });
	for (const detached of [buf, view] as (ArrayBuffer | Uint8Array)[]) {
		const res = evaluator.evaluateGraph(
			{
				format: 'dataflow/1',
				inputs: [{ id: 'x', to: { node: 'p', port: 'x' } }],
				nodes: [{ id: 'p', op: 'pass' }],
				edges: [],
				outputs: { out: { node: 'p', port: 'out' } }
			},
			{ inputs: { x: { revision: 'r1', value: detached } } }
		);
		if (!res.ok) throw new Error(res.message);
		const published = res.value.outputs.out as Record<string, unknown>;
		expect(published).not.toBe(detached);
		published.tag = 99;
		expect((detached as unknown as Record<string, unknown>).tag).toBeUndefined();
	}
});
