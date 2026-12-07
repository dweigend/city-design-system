import { defaults } from '../../../config/dataflow';
import { required } from '../invariant';
import { clonePlainData } from './detach';
import type { Completion, RunNode } from './run';
import { isPlainData, reachableObjects } from './value-graph';

type Cached = { stepsUsed: number } & (
	| { output: unknown; bindings: Map<object, number> }
	| { restore(input: unknown, parameters: unknown): unknown }
);
class Uncached extends Error {
	constructor(readonly completion: Completion) {
		super('Opaque output');
	}
}

function store(node: RunNode, input: unknown, completion: Completion): Cached {
	const codec = node.op.checkpoint;
	const { stepsUsed } = completion;
	if (codec?.memoize) return { stepsUsed, restore: codec.memoize(completion.output) };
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
	return { stepsUsed, output, bindings };
}

function materialize({ op, node }: RunNode, input: unknown, cached: Cached): Completion {
	const { stepsUsed } = cached;
	if ('restore' in cached) return { stepsUsed, output: cached.restore(input, node.params) };
	const objects = cached.bindings.size ? reachableObjects([input]) : [];
	const copy = clonePlainData(cached.output, {
		reuse(value) {
			const index = cached.bindings.get(value);
			return index === undefined ? undefined : objects[index];
		}
	});
	return {
		stepsUsed,
		output: op.checkpoint ? op.checkpoint.restore(copy, input, node.params) : copy
	};
}

type Compute = () => Completion;
export type NodeMemo = ReturnType<typeof createNodeMemo>;

export function createNodeMemo() {
	const cache = new Map<string, Map<string, Cached>>();
	function lookup(node: RunNode, create: () => Cached) {
		const { nodeId, inputRevision } = node.runKey;
		let revisions = cache.get(nodeId);
		const prior = revisions?.get(inputRevision);
		const value = prior ?? create();
		if (!revisions) cache.set(nodeId, (revisions = new Map<string, Cached>()));
		revisions.delete(inputRevision);
		revisions.set(inputRevision, value);
		if (revisions.size > defaults.nodeCacheRevisions)
			revisions.delete(required(revisions.keys().next().value, 'oldest node revision'));
		return value;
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
				if (cached.stepsUsed > sliceSteps) return compute();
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
