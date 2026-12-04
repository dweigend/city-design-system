import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

const forward = {
	id: 'forward',
	ports: { inputs: ['in'], outputs: ['out'] },
	run: (value) => ({ ok: true, value })
} satisfies Op<object, object, undefined>;
const compare = {
	id: 'compare',
	ports: { inputs: ['edge', 'external'], outputs: ['same'] },
	run: ({ edge, external }) => ({ ok: true, value: edge === external.get('value') })
} satisfies Op<{ edge: object; external: Map<string, object> }, boolean, undefined>;
const registry = createOpRegistry([forward, compare]);
const doc: GraphDoc = {
	format: 'dataflow/1',
	nodes: [
		{ id: 'a', op: forward.id },
		{ id: 'b', op: compare.id }
	],
	edges: [{ id: 'link', from: { node: 'a', port: 'out' }, to: { node: 'b', port: 'edge' } }],
	inputs: [
		{ id: 'z', to: { node: 'a', port: 'in' } },
		{ id: 'a', to: { node: 'b', port: 'external' } }
	],
	outputs: { same: { node: 'b', port: 'same' } }
};
test('resumed nodes rebind shared references into the current external inputs', () => {
	const shared = {};
	const options = {
		inputs: {
			a: { value: new Map([['value', shared]]), revision: '1' },
			z: { value: shared, revision: '1' }
		}
	};
	const evaluator = createGraphEvaluator(registry);
	expect(evaluator.evaluateGraph(doc, options)).toMatchObject({
		ok: true,
		value: { outputs: { same: true } }
	});
	const budget = { stepLimit: 2, sliceSteps: 1 };
	const paused = evaluator.advanceGraph(doc, budget, options);
	if (paused.status !== 'paused') throw new Error(JSON.stringify(paused));
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	expect(createGraphEvaluator(registry).advanceGraph(doc, budget, options, saved)).toMatchObject({
		status: 'complete',
		output: { outputs: { same: true } }
	});
});
