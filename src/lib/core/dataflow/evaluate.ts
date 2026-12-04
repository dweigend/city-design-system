import { createDeriveCache } from '../derive';
import { createContext } from './checkpoint';
import { atomicSteps, initialSteps, restore, snapshot, stepCount, type Progress } from './progress';
import {
	checkOutput,
	failure,
	nodeInput,
	prepareRun,
	readEvaluation,
	type Completion,
	type Run,
	type RunNode
} from './run';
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

type CacheSlot = { completion?: Completion };
function validBudget(budget: StepBudget) {
	return (
		budget &&
		stepCount(budget.stepLimit, atomicSteps) &&
		stepCount(budget.sliceSteps, atomicSteps) &&
		budget.sliceSteps <= budget.stepLimit
	);
}

function advanceNode(run: Run, progress: Progress, node: RunNode, budget: StepBudget) {
	const {
		op,
		node: { params }
	} = node;
	const active = progress.active;
	const input = nodeInput(run, progress.completed, node);
	const random = active?.random ?? createContext(node.runKey);
	if (op.advance) {
		const result = op.advance(input, params, active?.state, budget, random.context);
		if (result.status === 'error') return result;
		const min = result.status === 'paused' ? atomicSteps : initialSteps;
		if (!stepCount(result.stepsUsed, min) || result.stepsUsed > budget.sliceSteps)
			throw new RangeError('Operation reported invalid step consumption');
		if (result.status === 'complete') return result;
		return {
			...result,
			live: {
				stepsUsed: (active?.stepsUsed ?? initialSteps) + result.stepsUsed,
				state: result.continuation,
				random
			}
		};
	}
	const result = op.runWithContext
		? op.runWithContext(input, params, random.context)
		: op.run(input, params);
	return result.ok
		? { status: 'complete' as const, output: result.value, stepsUsed: atomicSteps }
		: { status: 'error' as const, code: result.code, message: result.message };
}

function message(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function createGraphEvaluator(registry: OpRegistry) {
	const memo = createDeriveCache<object, CacheSlot>();
	const scope = {};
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
			return { status: 'error', code: 'invalid-continuation', message: message(error) };
		}
		const start = progress.stepsUsed;
		if (start > budget.stepLimit)
			return {
				status: 'error',
				code: 'invalid-budget',
				message: 'Step limit precedes the checkpoint'
			};
		let exhausted = false;
		const limit = start + Math.min(budget.stepLimit - start, budget.sliceSteps);
		while (progress.cursor < run.order.length && progress.stepsUsed < limit) {
			const node = run.order[progress.cursor];
			const activeSteps = progress.active?.stepsUsed ?? initialSteps;
			const remaining = limit - progress.stepsUsed;
			const cached = memo(scope, [node.node.id], node.runKey.inputRevision, () => ({}));
			try {
				const hit =
					!progress.active && cached.completion && cached.completion.stepsUsed <= remaining
						? cached.completion
						: undefined;
				const result = hit
					? { status: 'complete' as const, ...hit }
					: advanceNode(run, progress, node, {
							stepLimit: budget.stepLimit - progress.stepsUsed + activeSteps,
							sliceSteps: remaining
						});
				if (result.status === 'error') return { ...result, nodeId: node.node.id };
				progress.stepsUsed += result.stepsUsed;
				if (result.status !== 'complete') {
					progress.active = result.live;
					if (result.status === 'budget-exhausted') {
						exhausted = true;
						break;
					}
					continue;
				}
				checkOutput(node, result.output);
				const completion = { output: result.output, stepsUsed: activeSteps + result.stepsUsed };
				cached.completion = completion;
				progress.completed.set(node.node.id, completion);
				progress.cursor++;
				progress.active = undefined;
			} catch (error) {
				return {
					status: 'error',
					code: 'operation-error',
					message: message(error),
					nodeId: node.node.id
				};
			}
		}

		const stepsUsed = progress.stepsUsed - start;
		if (progress.cursor === run.order.length)
			return { status: 'complete', output: readEvaluation(run, progress.completed), stepsUsed };
		try {
			const status =
				exhausted || progress.stepsUsed === budget.stepLimit ? 'budget-exhausted' : 'paused';
			return { status, continuation: snapshot(run, progress), stepsUsed };
		} catch (error) {
			return {
				status: 'error',
				code: 'invalid-checkpoint',
				message: message(error),
				nodeId: run.order[progress.cursor].node.id
			};
		}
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
