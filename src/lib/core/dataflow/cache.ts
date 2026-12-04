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

export type MemoForNode = (node: RunNode, input: unknown, compute: () => Completion) => Completion;

export function createNodeMemo(): MemoForNode {
	const cache = createDeriveCache<object, Cached>();
	const scope = {};
	return (node, input, compute) => {
		const { runKey } = node;
		try {
			let fresh: Completion | undefined;
			const cached = cache(scope, [runKey.nodeId], runKey.inputRevision, () => {
				const stored = store(node, input, compute());
				fresh = materialize(node, input, stored);
				return stored;
			});
			return fresh ?? materialize(node, input, cached);
		} catch (error) {
			if (error instanceof Uncached) return error.completion;
			throw error;
		}
	};
}
