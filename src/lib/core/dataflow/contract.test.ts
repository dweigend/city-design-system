import { expect, test } from 'bun:test';
import { doc, example, registry } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	readGraphDoc,
	encodeGraphDoc,
	resolveGraph,
	type GraphDoc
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
	expect(encodeGraphDoc(unordered)).toBe(encodeGraphDoc(doc));
	expect(readGraphDoc(JSON.parse(encodeGraphDoc(doc)))).toEqual({ ok: true, value: doc });
	const circular: Record<string, unknown> = {};
	circular.self = circular;
	const evaluator = createGraphEvaluator(registry);
	for (const params of [
		circular,
		{ by: Infinity },
		{ by: undefined },
		new Map(),
		{ by: () => 3 }
	]) {
		const invalid = { ...doc, nodes: [{ ...doc.nodes[0], params }, doc.nodes[1]] };
		const failure = { ok: false, code: 'invalid-parameters', nodeId: 'a' };
		expect(readGraphDoc(invalid)).toMatchObject(failure);
		expect(evaluator.evaluateGraph(invalid)).toMatchObject(failure);
	}
});

test('one external input feeds several ports and encodes canonically', () => {
	const side = { ...doc.inputs[0], to: { node: 'c', port: 'number' } };
	const inputs = [side, ...doc.inputs];
	const fanned: GraphDoc = {
		...doc,
		nodes: [...doc.nodes, { id: 'c', op: 'add', params: { by: 1 } }],
		inputs,
		outputs: { ...doc.outputs, side: { node: 'c', port: 'sum' } }
	};
	const result = createGraphEvaluator(registry).evaluateGraph(fanned, {
		inputs: { initial: { revision: 'fixed', value: 2 } }
	});
	expect(result).toMatchObject({ ok: true, value: { outputs: { sum: 10, side: 3 } } });
	const reversed = { ...fanned, inputs: [...inputs].reverse() };
	expect(encodeGraphDoc(reversed)).toBe(encodeGraphDoc(fanned));
	const conflicting = { ...fanned, inputs: [{ ...inputs[0], kind: 'text' }, doc.inputs[0]] };
	expect(resolveGraph(conflicting, registry)).toMatchObject({ ok: false, code: 'duplicate-input' });
});

test('operation registration rejects duplicate names and mismatched port specifications', () => {
	const op = {
		id: 'ports',
		ports: { inputs: ['in'], outputs: ['out'] },
		run: () => ({ ok: true as const, value: 1 })
	};
	for (const ports of [
		{ ...op.ports, inputs: ['in', 'in'] },
		{ ...op.ports, outputs: ['out', 'out'] }
	])
		expect(() => createOpRegistry([{ ...op, ports }])).toThrow(RangeError);
	for (const names of [[], ['typo'], ['in', 'in']]) {
		const inputs = names.map((name) => ({ name, kind: 'number' }));
		const outputs = [{ name: 'out', kind: 'number' }];
		const candidate = { ...op, portSpecs: { inputs, outputs } };
		expect(() => createOpRegistry([candidate])).toThrow(RangeError);
	}
});
