import { createGraphEvaluator, createOpRegistry, type GraphDoc, type Op } from './index';

export const add = {
	id: 'add',
	ports: { inputs: ['number'], outputs: ['sum'] },
	portSpecs: {
		inputs: [{ name: 'number', kind: 'number' }],
		outputs: [{ name: 'sum', kind: 'number' }]
	},
	run: (input, { by }) => ({ ok: true, value: input + by })
} satisfies Op<number, number, { by: number }>;

export const registry = createOpRegistry([add]);

export const doc = {
	format: 'dataflow/1',
	nodes: [
		{ id: 'a', op: 'add', params: { by: 3 } },
		{ id: 'b', op: 'add', params: { by: 5 } }
	],
	edges: [{ id: 'sum', from: { node: 'a', port: 'sum' }, to: { node: 'b', port: 'number' } }],
	inputs: [{ id: 'initial', to: { node: 'a', port: 'number' }, kind: 'number' }],
	outputs: { sum: { node: 'b', port: 'sum' } }
} satisfies GraphDoc;

export function example() {
	return createGraphEvaluator(registry).evaluateGraph(doc, {
		inputs: { initial: { revision: 'fixed', value: 2 } }
	});
}
