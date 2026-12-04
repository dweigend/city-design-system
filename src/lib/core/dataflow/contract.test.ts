import { expect, test } from 'bun:test';
import { add, doc, example, registry } from './example';
import {
	createGraphEvaluator,
	createOpRegistry,
	readGraphDoc,
	encodeGraphDoc,
	resolveGraph,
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
	expect(encodeGraphDoc(unordered)).toBe(encodeGraphDoc(doc));
	expect(readGraphDoc(JSON.parse(encodeGraphDoc(doc)))).toEqual({ ok: true, value: doc });
	expect(readGraphDoc({ ...doc, format: 'dataflow/2' })).toMatchObject({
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
		expect(readGraphDoc(invalid)).toMatchObject({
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
		expect(resolveGraph({ ...doc, ...changes }, registry)).toMatchObject({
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
		resolveGraph(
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
