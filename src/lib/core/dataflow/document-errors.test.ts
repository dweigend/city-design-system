import { expect, test } from 'bun:test';
import { doc, registry } from './example';
import { readGraphDoc, resolveGraph, type GraphDoc } from './index';

const edge = doc.edges[0];
const cases: ReadonlyArray<[string, Partial<GraphDoc>, string, object]> = [
	[
		'unknown source port',
		{ edges: [{ ...edge, from: { ...edge.from, port: 'absent' } }] },
		'unknown-port',
		{ edgeId: edge.id, message: 'Unknown output port' }
	],
	[
		'unknown target port',
		{ edges: [{ ...edge, to: { ...edge.to, port: 'absent' } }] },
		'unknown-port',
		{ edgeId: edge.id, message: 'Unknown input port' }
	],
	[
		'incompatible kinds',
		{ inputs: [{ ...doc.inputs[0], kind: 'text' }] },
		'port-type-mismatch',
		{ inputId: 'initial' }
	],
	[
		'two writers',
		{ edges: [edge, { ...edge, id: 'second' }] },
		'duplicate-input-binding',
		{ edgeId: 'sum', nodeId: 'b', port: 'number' }
	]
];

for (const [label, change, code, address] of cases)
	test(label, () => {
		expect(resolveGraph({ ...doc, ...change }, registry)).toMatchObject({
			ok: false,
			code,
			...address
		});
	});

test('unsupported document versions have a different code from malformed documents', () => {
	expect(readGraphDoc({ ...doc, format: 'dataflow/2' })).toMatchObject({
		ok: false,
		code: 'unsupported-version'
	});
});

test('missing or non-string versions are malformed', () => {
	expect(readGraphDoc({ ...doc, format: undefined })).toMatchObject({
		ok: false,
		code: 'invalid-document'
	});
	expect(readGraphDoc({ ...doc, format: 1 })).toMatchObject({
		ok: false,
		code: 'invalid-document'
	});
});

test('unknown top-level document fields are rejected', () => {
	expect(readGraphDoc({ ...doc, junk: 1 })).toMatchObject({ ok: false, code: 'invalid-document' });
});
