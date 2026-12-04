import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphContinuation,
	type GraphDoc,
	type Op
} from './index';

function resume(op: ReturnType<typeof fidelityOp>) {
	const evaluator = createGraphEvaluator(createOpRegistry([op]));
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'a', op: op.id, params: { count: 2 } }],
		edges: [],
		outputs: { out: { node: 'a', port: 'out' } }
	};
	const budget = { stepLimit: 2, sliceSteps: 1 };
	const paused = evaluator.advanceGraph(doc, budget);
	if (paused.status !== 'paused') throw new Error(JSON.stringify(paused));
	const saved = JSON.parse(JSON.stringify(paused.continuation)) as GraphContinuation;
	const result = evaluator.advanceGraph(doc, budget, {}, saved);
	if (result.status !== 'complete') throw new Error(JSON.stringify(result));
	return result.output.outputs.out;
}

function fidelityOp() {
	const op = {
		id: 'fidelity',
		ports: { inputs: [], outputs: ['out'] },
		run: () => ({ ok: true, value: null }),
		advance: (_input, params, previous) => {
			if (previous)
				return {
					status: 'complete',
					output: { previous, sameParams: previous.params === params },
					stepsUsed: 1
				};
			const map = Object.assign(new Map([['k', 9]]), { meta: 7 });
			const set = Object.assign(new Set([map]), { meta: 8 });
			const sealed = Object.seal({ x: 5 });
			const frozen = Object.freeze({ x: 1 });
			const hidden = Object.defineProperty({}, 'hidden', {
				value: frozen,
				enumerable: false,
				configurable: true,
				writable: false
			});
			const view = new Uint16Array([257]);
			const buffer = view.buffer;
			return {
				status: 'paused',
				continuation: { map, set, sealed, frozen, hidden, params, view, buffer },
				stepsUsed: 1
			};
		}
	} satisfies Op<
		undefined,
		unknown,
		unknown,
		string,
		{
			map: Map<string, number> & { meta: number };
			set: Set<unknown> & { meta: number };
			sealed: { x: number };
			frozen: { x: number };
			hidden: object;
			params: unknown;
			view: Uint16Array;
			buffer: ArrayBufferLike;
		}
	>;
	return op;
}

test('checkpoint preserves collection own properties, descriptors, extensibility and params identity', () => {
	const result = resume(fidelityOp()) as {
		sameParams: boolean;
		previous: {
			map: Map<string, number> & { meta: number };
			set: Set<unknown> & { meta: number };
			frozen: object;
			sealed: object;
			hidden: object;
			view: Uint16Array;
			buffer: ArrayBufferLike;
		};
	};
	const { map, set, frozen, sealed, hidden, view, buffer } = result.previous;
	expect(map.meta).toBe(7);
	expect(set.meta).toBe(8);
	expect(set.has(map)).toBe(true);
	expect(Object.isFrozen(frozen)).toBe(true);
	expect(Object.isSealed(sealed)).toBe(true);
	expect(Object.getOwnPropertyDescriptor(hidden, 'hidden')).toEqual({
		value: frozen,
		writable: false,
		enumerable: false,
		configurable: true
	});
	expect(Object.getOwnPropertyDescriptor(hidden, 'hidden')?.value).toBe(frozen);
	expect(view[0]).toBe(257);
	expect(view.buffer).toBe(buffer);
	expect(result.sameParams).toBe(true);
});
