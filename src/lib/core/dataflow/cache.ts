import { createDeriveCache } from '../derive';
import { detachOutput } from './detach';
import type { Completion, RunNode } from './run';
import { reachableObjects } from './value-graph';

type Cached = {
	completion: Completion;
	bindings: WeakMap<object, number>;
	bound: boolean;
	closureInputs?: readonly object[];
	cacheable: boolean;
};

function canonicalInput(objects: readonly object[], rawInputOf: WeakMap<object, object>) {
	return objects.map((entry) => rawInputOf.get(entry) ?? entry);
}

function isolate(
	completion: Completion,
	input: unknown,
	external: WeakSet<object>,
	rawInputOf: WeakMap<object, object>
): Cached {
	const inputObjects = reachableObjects([input]);
	const indices = new WeakMap(inputObjects.map((value, i) => [value, i] as const));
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
	return {
		completion: { ...completion, output: detached.value },
		bindings,
		bound,
		closureInputs: detached.hasClosure ? canonicalInput(inputObjects, rawInputOf) : undefined,
		cacheable: !detached.unfreezableClosure
	};
}

function rebind(
	cached: Cached,
	input: unknown,
	external: WeakSet<object>,
	rawInputOf: WeakMap<object, object>
): Completion | undefined {
	if (!cached.cacheable) return undefined;
	const objects = cached.bound || cached.closureInputs ? reachableObjects([input]) : [];
	if (cached.closureInputs) {
		const identities = canonicalInput(objects, rawInputOf);
		if (
			identities.length !== cached.closureInputs.length ||
			cached.closureInputs.some((entry, index) => identities[index] !== entry)
		)
			return undefined;
	}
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
	external: WeakSet<object>,
	rawInputOf: WeakMap<object, object>
) => Completion;

export function createNodeMemo(): MemoForNode {
	const cache = createDeriveCache<object, Cached>();
	const scope = {};
	return ({ runKey }, input, compute, external, rawInputOf) => {
		let fresh: Completion | undefined;
		const cached = cache(scope, [runKey.nodeId], runKey.inputRevision, () => {
			fresh = compute();
			return isolate(fresh, input, external, rawInputOf);
		});
		if (fresh) return fresh;
		const rebound = rebind(cached, input, external, rawInputOf);
		if (rebound) return rebound;
		fresh = compute();
		Object.assign(cached, isolate(fresh, input, external, rawInputOf));
		return fresh;
	};
}
