import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

type Key = { owner?: Value };
type Value = { key: Key; map: Map<Key, number>; set?: Set<Value>; items?: Value[] };

function graphFixture(createValue: () => Value, readValue: (value: Value) => unknown) {
	const source = {
		id: 'source',
		ports: { inputs: [], outputs: ['value'] },
		run: () => ({ ok: true, value: createValue() })
	} satisfies Op<undefined, Value, undefined>;
	const read = {
		id: 'read',
		ports: { inputs: ['value'], outputs: ['read'] },
		run: (input) => ({ ok: true, value: readValue(input) })
	} satisfies Op<Value, unknown, undefined>;
	const registry = createOpRegistry([source, read]);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'a', op: source.id },
			{ id: 'b', op: read.id }
		],
		edges: [{ id: 'value', from: { node: 'a', port: 'value' }, to: { node: 'b', port: 'value' } }],
		outputs: { read: { node: 'b', port: 'read' } }
	};
	return { registry, doc };
}

function expectResumedValue(fixture: ReturnType<typeof graphFixture>, read: unknown) {
	const { registry, doc } = fixture;
	const budget = { stepLimit: 2, sliceSteps: 1 };
	expect(createGraphEvaluator(registry).evaluateGraph(doc)).toMatchObject({
		ok: true,
		value: { outputs: { read } }
	});
	const paused = createGraphEvaluator(registry).advanceGraph(doc, budget);
	expect(paused.status).toBe('paused');
	if (paused.status !== 'paused') return;
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	expect(createGraphEvaluator(registry).advanceGraph(doc, budget, {}, saved)).toMatchObject({
		status: 'complete',
		output: { outputs: { read } }
	});
}

test('checkpoint restores shared identity between an object property and a map key', () => {
	const fixture = graphFixture(
		() => {
			const key = {};
			return { key, map: new Map([[key, 17]]) };
		},
		({ key, map }) => map.get(key)
	);
	expectResumedValue(fixture, 17);
});

test('checkpoint restores cycles through records, arrays and sets', () => {
	const fixture = graphFixture(
		() => {
			const key: Key = {};
			const value: Value = { key, map: new Map([[key, 17]]), set: new Set(), items: [] };
			value.set?.add(value);
			value.items?.push(value);
			key.owner = value;
			return value;
		},
		(value) => [
			value.key.owner === value,
			value.items?.[0] === value,
			value.set?.has(value),
			value.map.get(value.key)
		]
	);
	expectResumedValue(fixture, [true, true, true, 17]);
});

test('one checkpoint object table preserves aliases across completed nodes and active state', () => {
	const source = {
		id: 'source',
		ports: { inputs: [], outputs: ['value'] },
		run: () => ({ ok: true, value: { marker: true } })
	} satisfies Op<undefined, object, undefined>;
	const forward = {
		id: 'forward',
		ports: { inputs: ['in'], outputs: ['value'] },
		run: (value) => ({ ok: true, value })
	} satisfies Op<object, object, undefined>;
	const compare = {
		id: 'compare',
		ports: { inputs: ['left', 'right'], outputs: ['value'] },
		run: ({ left, right }) => ({ ok: true, value: left === right }),
		advance({ left, right }, _params, saved, { sliceSteps }) {
			if (!saved && sliceSteps === 1) return { status: 'paused', continuation: left, stepsUsed: 1 };
			return {
				status: 'complete',
				output: left === right && (saved ?? left) === left,
				stepsUsed: saved ? 1 : 2
			};
		}
	} satisfies Op<{ left: object; right: object }, boolean, undefined, string, object>;
	const registry = createOpRegistry([source, forward, compare]);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [source, forward, compare].map(({ id }) => ({ id, op: id })),
		edges: [
			{
				id: 'forward',
				from: { node: 'source', port: 'value' },
				to: { node: 'forward', port: 'in' }
			},
			{
				id: 'left',
				from: { node: 'source', port: 'value' },
				to: { node: 'compare', port: 'left' }
			},
			{
				id: 'right',
				from: { node: 'forward', port: 'value' },
				to: { node: 'compare', port: 'right' }
			}
		],
		outputs: { read: { node: 'compare', port: 'value' } }
	};
	const paused = createGraphEvaluator(registry).advanceGraph(doc, { stepLimit: 4, sliceSteps: 3 });
	if (paused.status !== 'paused') throw new Error('Expected an active comparison');
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	expect(
		createGraphEvaluator(registry).advanceGraph(doc, { stepLimit: 4, sliceSteps: 1 }, {}, saved)
	).toMatchObject({ status: 'complete', output: { outputs: { read: true } } });
});
