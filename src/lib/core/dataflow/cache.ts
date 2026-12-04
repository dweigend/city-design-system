import { createDeriveCache } from '../derive';
import { detachOutput } from './detach';
import type { Completion, RunNode } from './run';
import { reachableObjects } from './value-graph';

type Cached = {
	completion: Completion;
	bindings: WeakMap<object, number>;
	bound: boolean;
};

function isolate(completion: Completion, input: unknown): Cached {
	const indices = new WeakMap(reachableObjects([input]).map((value, i) => [value, i] as const));
	const bindings = new WeakMap<object, number>();
	let bound = false;
	const output = detachOutput(completion.output, {
		copied(source, copy) {
			const index = indices.get(source);
			if (index === undefined) return;
			bindings.set(copy, index);
			bound = true;
		}
	});
	return { completion: { ...completion, output }, bindings, bound };
}

function rebind({ completion, bindings, bound }: Cached, input: unknown): Completion {
	const objects = bound ? reachableObjects([input]) : [];
	const output = detachOutput(completion.output, {
		reuse(source) {
			const index = bindings.get(source);
			return index === undefined ? undefined : objects[index];
		}
	});
	return { ...completion, output };
}

export type MemoForNode = (node: RunNode, input: unknown, compute: () => Completion) => Completion;

export function createNodeMemo(): MemoForNode {
	const cache = createDeriveCache<object, Cached>();
	const scope = {};
	return ({ runKey }, input, compute) => {
		let fresh: Completion | undefined;
		const cached = cache(scope, [runKey.nodeId], runKey.inputRevision, () => {
			fresh = compute();
			return isolate(fresh, input);
		});
		return fresh ?? rebind(cached, input);
	};
}
