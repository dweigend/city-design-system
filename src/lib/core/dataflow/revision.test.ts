import { expect, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type GraphDoc, type Op } from './index';

test('each node in a 100-node chain has a fixed-length hexadecimal input revision', () => {
	const revisions: string[] = [];
	const op = {
		id: 'increment',
		ports: { inputs: ['in'], outputs: ['out'] },
		run: (input) => ({ ok: true, value: input + 1 }),
		runWithContext(input, params, { runKey }) {
			revisions.push(runKey.inputRevision);
			return this.run(input, params);
		}
	} satisfies Op<number, number, undefined>;
	const length = 100;
	const nodes = Array.from({ length }, (_, i) => ({ id: String(i), op: op.id }));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes,
		edges: nodes.slice(1).map(({ id }, index) => ({
			id,
			from: { node: String(index), port: 'out' },
			to: { node: id, port: 'in' }
		})),
		inputs: [{ id: 'start', to: { node: '0', port: 'in' } }],
		outputs: { end: { node: String(length - 1), port: 'out' } }
	};
	const result = createGraphEvaluator(createOpRegistry([op])).evaluateGraph(doc, {
		inputs: { start: { value: 0, revision: 'start' } }
	});
	expect(result).toMatchObject({ ok: true, value: { outputs: { end: length } } });
	expect(revisions).toHaveLength(length);
	expect(new Set(revisions.map((revision) => revision.length))).toEqual(new Set([64]));
	expect(revisions.every((revision) => /^[\da-f]{64}$/.test(revision))).toBe(true);
});

test('the run key uses the SHA-256 of the UTF-8 canonical node revision payload', () => {
	const op = {
		id: 'source',
		ports: { inputs: [], outputs: ['revision'] },
		run: () => ({ ok: true, value: '' }),
		runWithContext: (_input, _params, { runKey }) => ({ ok: true, value: runKey.inputRevision })
	} satisfies Op<undefined, string, unknown>;
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: '水', op: op.id, params: { word: 'München' } }],
		edges: [],
		outputs: { v: { node: '水', port: 'revision' } }
	};
	const payload =
		'{"generatorVersion":"1","node":"水","op":"source","params":{"word":"München"},"seed":7,"writers":[]}';
	const expected = new Bun.CryptoHasher('sha256').update(payload).digest('hex');
	expect(
		createGraphEvaluator(createOpRegistry([op])).evaluateGraph(doc, { seed: 7 })
	).toMatchObject({ ok: true, value: { outputs: { v: expected } } });
});
