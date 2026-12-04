import { createContext } from './checkpoint';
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

export type CacheSlot = { completion?: Completion };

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

function executeNode(
	run: Run,
	progress: Progress,
	node: RunNode,
	budget: StepBudget,
	cached: CacheSlot
) {
	const activeSteps = progress.active?.stepsUsed ?? initialSteps;
	const hit = cached.completion;
	const result =
		!progress.active && hit && hit.stepsUsed <= budget.sliceSteps
			? { status: 'complete' as const, ...hit }
			: runOperation(run, progress, node, budget);
	if (result.status === 'error') return { ...result, nodeId: node.node.id };
	progress.stepsUsed += result.stepsUsed;
	if (result.status !== 'complete') {
		progress.active = result.live;
		return result.status;
	}
	checkOutput(node, result.output);
	const completion = { output: result.output, stepsUsed: activeSteps + result.stepsUsed };
	cached.completion = completion;
	progress.completed.set(node.node.id, completion);
	progress.cursor++;
	progress.active = undefined;
	return result.status;
}

function readSlice(
	run: Run,
	progress: Progress,
	stepsUsed: number,
	exhausted: boolean
): GraphAdvanceResult {
	if (progress.cursor === run.order.length)
		return { status: 'complete', output: readEvaluation(run, progress.completed), stepsUsed };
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
	memoForNode: (node: RunNode) => CacheSlot
): GraphAdvanceResult {
	const start = progress.stepsUsed;
	const limit = start + Math.min(budget.stepLimit - start, budget.sliceSteps);
	while (progress.cursor < run.order.length && progress.stepsUsed < limit) {
		const node = run.order[progress.cursor];
		const cached = memoForNode(node);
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
				cached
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
