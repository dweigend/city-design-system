import { createContext, seal, verifyChecksum } from './checkpoint';
import { createCheckpointReader, createCheckpointWriter } from './checkpoint-values';
import { compareText, list, record } from './document';
import { checkOutput, nodeInput, type Completion, type Run, type RunNode } from './run';
import type { ActiveNode, GraphContinuation } from './types';
import { reachableObjects } from './value-graph';

export const atomicSteps = /* Exact arithmetic: one atomic operation is one step. */ 1;
const firstNode = /* Exact arithmetic: the cursor is a zero-based index. */ 0;
const continuationFormat = 'dataflow-continuation/4';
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
	reader: ReturnType<typeof createCheckpointReader>,
	index: number
): LiveNode {
	if (!node?.op.advance || !stepCount(saved.stepsUsed) || !list(saved.random))
		throw new TypeError('Invalid active node');
	return {
		stepsUsed: saved.stepsUsed,
		state: reader.unpack(saved.state, index),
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
	reader: ReturnType<typeof createCheckpointReader>
) {
	const node = run.order[progress.cursor];
	if (
		!stepCount(stepsUsed, node.op.advance ? initialSteps : atomicSteps) ||
		(!node.op.advance && stepsUsed !== atomicSteps)
	)
		throw new TypeError('Invalid completed node step count');
	const data = reader.unpack(output, progress.cursor);
	const codec = node.op.checkpoint;
	const value = codec
		? codec.restore(data, nodeInput(run, progress.completed, node), node.node.params)
		: data;
	checkOutput(node, value);
	if (codec) reader.registerNode(progress.cursor, reachableObjects([value]));
	progress.completed.set(node.node.id, { output: value, stepsUsed });
	progress.cursor++;
	progress.stepsUsed += stepsUsed;
}

function externalObjects(run: Run) {
	const bindings = [...(run.doc.inputs ?? [])].sort(
		(a, b) => compareText(a.to.node, b.to.node) || compareText(a.to.port, b.to.port)
	);
	return reachableObjects([
		...bindings.map(({ id }) => run.inputs[id].value),
		...run.order.map(({ node }) => node.params)
	]);
}

export function restore(run: Run, saved: GraphContinuation | undefined): Progress {
	const progress: Progress = { completed: new Map(), stepsUsed: initialSteps, cursor: firstNode };
	if (saved === undefined) return progress;
	checkCheckpoint(run, saved);
	const external = externalObjects(run);
	if (external.length !== saved.externalCount)
		throw new TypeError('Checkpoint external references do not match the bound inputs');
	const reader = createCheckpointReader(saved.objects, external);
	for (const completed of saved.completed) restoreCompleted(run, progress, completed, reader);
	if (saved.active !== undefined) {
		progress.active = restoreActive(
			saved.active,
			run.order[progress.cursor],
			reader,
			progress.cursor
		);
		progress.stepsUsed += progress.active.stepsUsed;
	}
	if (progress.stepsUsed !== saved.stepsUsed || !stepCount(progress.stepsUsed))
		throw new TypeError('Invalid checkpoint step count');
	return progress;
}

export function snapshot(run: Run, progress: Progress): GraphContinuation {
	const { cursor, stepsUsed, active } = progress;
	const external = externalObjects(run);
	const { pack, objects, registerNode } = createCheckpointWriter(external);
	return seal({
		format: continuationFormat,
		fingerprint: run.fingerprint,
		seed: run.seed,
		cursor,
		stepsUsed,
		externalCount: external.length,
		objects,
		completed: run.order.slice(0, cursor).map(({ node, op }, index) => {
			const completed = progress.completed.get(node.id) as Completion;
			const codec = op.checkpoint;
			const output = pack(codec ? codec.save(completed.output) : completed.output);
			if (codec) registerNode(index, reachableObjects([completed.output]));
			return { stepsUsed: completed.stepsUsed, output };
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
