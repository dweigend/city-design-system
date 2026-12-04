import { createDeriveCache } from '../derive';
import { executeSlice, type MemoForNode } from './execute';
import { atomicSteps, restore, stepCount, type Progress } from './progress';
import { failure, prepareRun, type Completion } from './run';
import type {
	GraphAdvanceResult,
	GraphContinuation,
	GraphDoc,
	GraphEvaluation,
	GraphFailure,
	GraphOptions,
	OpRegistry,
	StepBudget
} from './types';

const unlimitedBudget = { stepLimit: Number.MAX_SAFE_INTEGER, sliceSteps: Number.MAX_SAFE_INTEGER };

function validBudget(budget: StepBudget) {
	return (
		budget &&
		stepCount(budget.stepLimit, atomicSteps) &&
		stepCount(budget.sliceSteps, atomicSteps) &&
		budget.sliceSteps <= budget.stepLimit
	);
}

export function createGraphEvaluator(registry: OpRegistry) {
	const memo = createDeriveCache<object, Completion>();
	const scope = {};
	const memoForNode: MemoForNode = ({ runKey }, compute) =>
		memo(scope, [runKey.nodeId], runKey.inputRevision, compute);
	function drive(
		doc: GraphDoc,
		budget: StepBudget,
		options: GraphOptions,
		saved?: GraphContinuation
	): GraphAdvanceResult {
		if (!validBudget(budget))
			return {
				status: 'error',
				code: 'invalid-budget',
				message: 'Expected positive safe-integer limits with sliceSteps at most stepLimit'
			};
		const prepared = prepareRun(doc, registry, options);
		if (!prepared.ok) {
			const error = { ...prepared, status: 'error' as const };
			Reflect.deleteProperty(error, 'ok');
			return error;
		}
		const run = prepared.value;
		let progress: Progress;
		try {
			progress = restore(run, saved);
		} catch (error) {
			return {
				status: 'error',
				code: 'invalid-continuation',
				message: error instanceof Error ? error.message : String(error)
			};
		}
		const start = progress.stepsUsed;
		if (start > budget.stepLimit)
			return {
				status: 'error',
				code: 'invalid-budget',
				message: 'Step limit precedes the checkpoint'
			};
		// The restored outputs belong to the checkpoint's object graph. Do not mix in cached references from another run.
		return executeSlice(run, progress, budget, saved ? (_node, compute) => compute() : memoForNode);
	}

	return Object.freeze({
		/** Runs the same driver to completion using the maximum safe step limit. */
		evaluateGraph(
			doc: GraphDoc,
			options: GraphOptions = {}
		): GraphFailure | Readonly<{ ok: true; value: GraphEvaluation }> {
			const result = drive(doc, unlimitedBudget, options);
			if (result.status === 'complete') return { ok: true, value: result.output } as const;
			if (result.status === 'error') {
				const error = { ...result, ok: false } as const;
				Reflect.deleteProperty(error, 'status');
				return error;
			}
			return failure('budget-exhausted', 'Graph driver exhausted its step budget');
		},
		/** Runs one slice or restores a checkpoint against the same graph, inputs and seed. */
		advanceGraph(
			doc: GraphDoc,
			budget: StepBudget,
			options: GraphOptions = {},
			saved?: GraphContinuation
		) {
			return drive(doc, budget, options, saved);
		}
	});
}
