import { readGraphEditorView, type GraphEditorEdge, type GraphEditorNode } from './index';

/** A source value feeding two chained operations, with the second one moved by hand. */
export const nodes: readonly GraphEditorNode[] = [
	{
		id: 'seed',
		label: 'seed',
		op: 'number',
		role: 'input',
		inputs: [],
		outputs: [{ name: 'value' }]
	},
	{
		id: 'double',
		label: 'double',
		op: 'multiply',
		inputs: [{ name: 'value', kind: 'number' }],
		outputs: [{ name: 'value', kind: 'number' }],
		parameters: [{ id: 'exact', label: 'Exact', kind: 'boolean', value: true }]
	},
	{
		id: 'total',
		label: 'total',
		op: 'add',
		position: { x: 600, y: 40 },
		inputs: [
			{ name: 'a', kind: 'number' },
			{ name: 'b', kind: 'number', optional: true }
		],
		outputs: [{ name: 'sum', kind: 'number' }]
	}
];

export const edges: readonly GraphEditorEdge[] = [
	{
		id: 'seed-double',
		from: { node: 'seed', port: 'value' },
		to: { node: 'double', port: 'value' }
	},
	{ id: 'double-total', from: { node: 'double', port: 'value' }, to: { node: 'total', port: 'a' } }
];

/** Places the fixed graph and attaches a port diagnostic and an unaddressed one. */
export function example() {
	return readGraphEditorView(nodes, edges, [
		{ message: 'Port "b" expects a number', code: 'missing-input', nodeId: 'total', port: 'b' },
		{ message: 'Unexpected token in JSON', code: 'invalid-document' }
	]);
}
