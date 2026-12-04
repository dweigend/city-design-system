import { createContext } from './checkpoint';
import { detachOutput } from './detach';
import { atomicSteps, initialSteps, snapshot, stepCount, type Progress } from './progress';
import {
	checkOutput,
	nodeInput,
	readEvaluation,
	type Completion,
	type Run,
	type RunNode
} from './run';
import type { GraphAdvanceResult, StepBudget } from './types';

export type MemoForNode = (node: RunNode, compute: () => Completion) => Completion;

function advanceOperation(
	advance: NonNullable<RunNode['op']['advance']>,
	run: Run,
	progress: Progress,
	node: RunNode,
	budget: StepBudget
) {
	const active = progress.active;
	const random = active ? active.random : createContext(node.runKey);
	const result = advance.call(
		node.op,
		nodeInput(run, progress.completed, node),
		node.node.params,
		active?.state,
		budget,
		random.context
	);
	if (result.status === 'error') return result;
	const min = result.status === 'paused' ? atomicSteps : initialSteps;
	if (!stepCount(result.stepsUsed, min) || result.stepsUsed > budget.sliceSteps)
		throw new RangeError('Operation reported invalid step consumption');
	if (result.status === 'complete') return result;
	return {
		...result,
		live: {
			stepsUsed: active ? active.stepsUsed + result.stepsUsed : result.stepsUsed,
			state: result.continuation,
			random
		}
	};
}

function runOperation(run: Run, progress: Progress, node: RunNode, budget: StepBudget) {
	const {
		op,
		node: { params }
	} = node;
	if (op.advance) return advanceOperation(op.advance, run, progress, node, budget);
	const input = nodeInput(run, progress.completed, node);
	const result = op.runWithContext
		? op.runWithContext(input, params, createContext(node.runKey).context)
		: op.run(input, params);
	return result.ok
		? { status: 'complete' as const, output: result.value, stepsUsed: atomicSteps }
		: { status: 'error' as const, code: result.code, message: result.message };
}

type StoppedSlice = Exclude<ReturnType<typeof runOperation>, { status: 'complete' }>;

class NodeStopped extends Error {
	constructor(readonly slice: StoppedSlice) {
		super('Node did not complete');
	}
}

function resolveCompletion(
	run: Run,
	progress: Progress,
	node: RunNode,
	budget: StepBudget,
	memoForNode: MemoForNode
): Completion {
	const activeSteps = progress.active?.stepsUsed ?? initialSteps;
	function compute() {
		const result = runOperation(run, progress, node, budget);
		if (result.status !== 'complete') throw new NodeStopped(result);
		checkOutput(node, result.output);
		return { output: result.output, stepsUsed: activeSteps + result.stepsUsed };
	}
	if (progress.active) {
		const completed = compute();
		memoForNode(node, () => completed);
		return completed;
	}
	const completed = memoForNode(node, compute);
	return completed.stepsUsed <= budget.sliceSteps ? completed : compute();
}

function suspendNode(progress: Progress, node: RunNode, result: StoppedSlice) {
	if (result.status === 'error') return { ...result, nodeId: node.node.id };
	progress.stepsUsed += result.stepsUsed;
	progress.active = result.live;
	return result.status;
}

function executeNode(
	run: Run,
	progress: Progress,
	node: RunNode,
	budget: StepBudget,
	memoForNode: MemoForNode
) {
	const activeSteps = progress.active?.stepsUsed ?? initialSteps;
	let completed;
	try {
		completed = resolveCompletion(run, progress, node, budget, memoForNode);
	} catch (error) {
		if (error instanceof NodeStopped) return suspendNode(progress, node, error.slice);
		throw error;
	}
	progress.stepsUsed += completed.stepsUsed - activeSteps;
	progress.completed.set(node.node.id, completed);
	progress.cursor++;
	progress.active = undefined;
	return 'complete' as const;
}

function readSlice(
	run: Run,
	progress: Progress,
	stepsUsed: number,
	exhausted: boolean
): GraphAdvanceResult {
	if (progress.cursor === run.order.length)
		// Detach at publication so every caller gets a private view of the cached graph.
		return {
			status: 'complete',
			output: detachOutput(readEvaluation(run, progress.completed)),
			stepsUsed
		};
	try {
		return {
			status: exhausted ? 'budget-exhausted' : 'paused',
			continuation: snapshot(run, progress),
			stepsUsed
		};
	} catch (error) {
		return {
			status: 'error',
			code: 'invalid-checkpoint',
			message: error instanceof Error ? error.message : String(error),
			nodeId: run.order[progress.cursor].node.id
		};
	}
}

export function executeSlice(
	run: Run,
	progress: Progress,
	budget: StepBudget,
	memoForNode: MemoForNode
): GraphAdvanceResult {
	const start = progress.stepsUsed;
	const limit = start + Math.min(budget.stepLimit - start, budget.sliceSteps);
	while (progress.cursor < run.order.length && progress.stepsUsed < limit) {
		const node = run.order[progress.cursor];
		try {
			const result = executeNode(
				run,
				progress,
				node,
				{
					stepLimit:
						budget.stepLimit - progress.stepsUsed + (progress.active?.stepsUsed ?? initialSteps),
					sliceSteps: limit - progress.stepsUsed
				},
				memoForNode
			);
			if (typeof result === 'object') return result;
			if (result === 'budget-exhausted')
				return readSlice(run, progress, progress.stepsUsed - start, true);
		} catch (error) {
			return {
				status: 'error',
				code: 'operation-error',
				message: error instanceof Error ? error.message : String(error),
				nodeId: node.node.id
			};
		}
	}
	return readSlice(
		run,
		progress,
		progress.stepsUsed - start,
		progress.stepsUsed === budget.stepLimit
	);
}
