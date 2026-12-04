import { createDeriveCache } from '../derive';
import { clonePlainData } from './detach';
import type { Completion, RunNode } from './run';
import { isPlainData, reachableObjects } from './value-graph';

type Cached = { completion: Completion; bindings: Map<object, number> };
class Uncached extends Error {
	constructor(readonly completion: Completion) {
		super('Opaque output');
	}
}

function store(node: RunNode, input: unknown, completion: Completion): Cached {
	const codec = node.op.checkpoint;
	const value = codec ? codec.save(completion.output) : completion.output;
	if (!isPlainData(value)) {
		if (codec) throw new TypeError('Expected plain data from checkpoint.save');
		throw new Uncached(completion);
	}
	const indices = new WeakMap(
		(codec ? [] : reachableObjects([input])).map((value, i) => [value, i] as const)
	);
	const bindings = new Map<object, number>();
	const output = clonePlainData(value, {
		copied(source, copy) {
			const index = indices.get(source);
			if (index !== undefined) bindings.set(copy, index);
		}
	});
	return { completion: { ...completion, output }, bindings };
}

function materialize({ op, node }: RunNode, input: unknown, cached: Cached): Completion {
	const objects = cached.bindings.size ? reachableObjects([input]) : [];
	const copy = clonePlainData(cached.completion.output, {
		reuse(value) {
			const index = cached.bindings.get(value);
			return index === undefined ? undefined : objects[index];
		}
	});
	return {
		stepsUsed: cached.completion.stepsUsed,
		output: op.checkpoint ? op.checkpoint.restore(copy, input, node.params) : copy
	};
}

type Compute = () => Completion;
export type NodeMemo = ReturnType<typeof createNodeMemo>;

export function createNodeMemo() {
	const cache = createDeriveCache<object, Cached>();
	const scope = {};
	function lookup(node: RunNode, create: () => Cached) {
		const { runKey } = node;
		return cache(scope, [runKey.nodeId], runKey.inputRevision, create);
	}
	return {
		run(node: RunNode, input: unknown, sliceSteps: number, compute: Compute) {
			try {
				let fresh: Completion | undefined;
				const cached = lookup(node, () => {
					const stored = store(node, input, compute());
					fresh = materialize(node, input, stored);
					return stored;
				});
				if (fresh) return fresh;
				if (cached.completion.stepsUsed > sliceSteps) return compute();
				return materialize(node, input, cached);
			} catch (error) {
				if (error instanceof Uncached) return error.completion;
				throw error;
			}
		},
		remember(node: RunNode, input: unknown, completion: Completion) {
			try {
				// A sliced completion can populate a miss without replacing or using an older result.
				lookup(node, () => store(node, input, completion));
			} catch (error) {
				if (!(error instanceof Uncached)) throw error;
			}
		}
	};
}
