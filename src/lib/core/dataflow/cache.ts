import { createDeriveCache } from '../derive';
import { detachOutput } from './detach';
import type { Completion, RunNode } from './run';
import { reachableObjects } from './value-graph';

type ClosureInput = { object: object; index: number };

type Cached = {
	completion: Completion;
	bindings: WeakMap<object, number>;
	bound: boolean;
	closureInputs: ClosureInput[];
	cacheable: boolean;
};

function isolate(completion: Completion, input: unknown, external: WeakSet<object>): Cached {
	const indices = new WeakMap(reachableObjects([input]).map((value, i) => [value, i] as const));
	const bindings = new WeakMap<object, number>();
	let bound = false;
	const detached = detachOutput(completion.output, {
		external,
		copied(source, copy) {
			const index = indices.get(source);
			if (index === undefined) return;
			bindings.set(copy, index);
			bound = true;
		}
	});
	const closureInputs = detached.intact.flatMap((object) => {
		const index = indices.get(object);
		return index === undefined ? [] : [{ object, index }];
	});
	return {
		completion: { ...completion, output: detached.value },
		bindings,
		bound,
		closureInputs,
		cacheable: !detached.unfreezableClosure
	};
}

function rebind(cached: Cached, input: unknown, external: WeakSet<object>): Completion | undefined {
	if (!cached.cacheable) return undefined;
	const objects = cached.bound || cached.closureInputs.length ? reachableObjects([input]) : [];
	if (cached.closureInputs.some(({ object, index }) => objects[index] !== object)) return undefined;
	const detached = detachOutput(cached.completion.output, {
		external,
		reuse(source) {
			const index = cached.bindings.get(source);
			return index === undefined ? undefined : objects[index];
		}
	});
	return { ...cached.completion, output: detached.value };
}

export type MemoForNode = (
	node: RunNode,
	input: unknown,
	compute: () => Completion,
	external: WeakSet<object>
) => Completion;

export function createNodeMemo(): MemoForNode {
	const cache = createDeriveCache<object, Cached>();
	const scope = {};
	return ({ runKey }, input, compute, external) => {
		let fresh: Completion | undefined;
		const cached = cache(scope, [runKey.nodeId], runKey.inputRevision, () => {
			fresh = compute();
			return isolate(fresh, input, external);
		});
		if (fresh) return fresh;
		const rebound = rebind(cached, input, external);
		if (rebound) return rebound;
		fresh = compute();
		Object.assign(cached, isolate(fresh, input, external));
		return fresh;
	};
}
