import { createContext, seal, verifyChecksum } from './checkpoint';
import { createCheckpointReader, createCheckpointWriter } from './checkpoint-values';
import { list, record } from './document';
import { checkOutput, nodeInput, type Completion, type Run, type RunNode } from './run';
import type { ActiveNode, GraphContinuation } from './types';

export const atomicSteps = /* Exact arithmetic: one atomic operation is one step. */ 1;
const firstNode = /* Exact arithmetic: the cursor is a zero-based index. */ 0;
const continuationFormat = 'dataflow-continuation/2';
export const initialSteps = /* Exact arithmetic: no steps before the first operation. */ 0;
export type Progress = {
	completed: Map<string, Completion>;
	stepsUsed: number;
	cursor: number;
	active?: LiveNode;
};
type LiveNode = {
	stepsUsed: number;
	state: unknown;
	random: ReturnType<typeof createContext>;
};

export function stepCount(value: number, min = initialSteps) {
	return Number.isSafeInteger(value) && value >= min;
}

function restoreActive(
	saved: ActiveNode,
	node: RunNode | undefined,
	unpack: ReturnType<typeof createCheckpointReader>
): LiveNode {
	if (!node?.op.advance || !stepCount(saved.stepsUsed) || !list(saved.random))
		throw new TypeError('Invalid active node');
	return {
		stepsUsed: saved.stepsUsed,
		state: unpack(saved.state),
		random: createContext(node.runKey, saved.random)
	};
}

function checkCheckpoint(run: Run, saved: GraphContinuation) {
	if (
		!record(saved) ||
		saved.format !== continuationFormat ||
		saved.fingerprint !== run.fingerprint ||
		saved.seed !== run.seed ||
		!list(saved.completed) ||
		!list(saved.objects) ||
		!validCursor(saved, run.order.length) ||
		!verifyChecksum(saved)
	)
		throw new TypeError('Checkpoint does not match the graph run');
}

function validCursor(saved: GraphContinuation, nodeCount: number) {
	return (
		stepCount(saved.stepsUsed) &&
		stepCount(saved.cursor) &&
		saved.cursor === saved.completed.length &&
		saved.cursor < nodeCount
	);
}

function restoreCompleted(
	run: Run,
	progress: Progress,
	{ stepsUsed, output }: GraphContinuation['completed'][number],
	unpack: ReturnType<typeof createCheckpointReader>
) {
	const node = run.order[progress.cursor];
	if (
		!stepCount(stepsUsed, node.op.advance ? initialSteps : atomicSteps) ||
		(!node.op.advance && stepsUsed !== atomicSteps)
	)
		throw new TypeError('Invalid completed node step count');
	const data = unpack(output);
	const input = nodeInput(run, progress.completed, node);
	const value = node.op.checkpoint
		? node.op.checkpoint.restore(data, input, node.node.params)
		: data;
	checkOutput(node, value);
	progress.completed.set(node.node.id, { output: value, stepsUsed });
	progress.cursor++;
	progress.stepsUsed += stepsUsed;
}

export function restore(run: Run, saved: GraphContinuation | undefined): Progress {
	const progress: Progress = { completed: new Map(), stepsUsed: initialSteps, cursor: firstNode };
	if (saved === undefined) return progress;
	checkCheckpoint(run, saved);
	const unpack = createCheckpointReader(saved.objects);
	for (const completed of saved.completed) restoreCompleted(run, progress, completed, unpack);
	if (saved.active !== undefined) {
		progress.active = restoreActive(saved.active, run.order[progress.cursor], unpack);
		progress.stepsUsed += progress.active.stepsUsed;
	}
	if (progress.stepsUsed !== saved.stepsUsed || !stepCount(progress.stepsUsed))
		throw new TypeError('Invalid checkpoint step count');
	return progress;
}

export function snapshot(run: Run, progress: Progress): GraphContinuation {
	const { cursor, stepsUsed, active } = progress;
	const { pack, objects } = createCheckpointWriter();
	return seal({
		format: continuationFormat,
		fingerprint: run.fingerprint,
		seed: run.seed,
		cursor,
		stepsUsed,
		objects,
		completed: run.order.slice(0, cursor).map(({ node, op }) => {
			const completed = progress.completed.get(node.id) as Completion;
			return {
				stepsUsed: completed.stepsUsed,
				output: pack(op.checkpoint ? op.checkpoint.save(completed.output) : completed.output)
			};
		}),
		...(active && {
			active: {
				stepsUsed: active.stepsUsed,
				state: pack(active.state),
				random: active.random.snapshot()
			}
		})
	});
}
