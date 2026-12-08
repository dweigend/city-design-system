import { defaults } from '../../../config/constraint-solver';
import type { Random, RandomState } from '../random';
import { isCount, isRecord } from './validation';

export type StepBudget = Readonly<{ stepLimit: number; sliceSteps: number }>;

export type SolverErrorCode =
	| 'invalid-grammar'
	| 'invalid-archetype'
	| 'invalid-port'
	| 'invalid-neighbor'
	| 'invalid-cell'
	| 'invalid-edge'
	| 'invalid-budget'
	| 'invalid-continuation'
	| 'invalid-assembly-options'
	| 'invalid-field'
	| 'invalid-conflict';

type InvalidInput = Readonly<{ status: 'invalid-input'; code: SolverErrorCode; message: string }>;
export type SolverContinuation<State> = Readonly<{
	format: 'constraint-solver/1';
	inputKey: string;
	randomState: RandomState;
	totalSteps: number;
	state: State;
	checksum: number;
}>;
export type SolverResult<Output, State> =
	| Readonly<{ status: 'resolved'; output: Output; stepsUsed: number }>
	| Readonly<{ status: 'unsatisfiable'; message: string; stepsUsed: number }>
	| Readonly<{
			status: 'paused' | 'budget-exhausted';
			continuation: SolverContinuation<State>;
			stepsUsed: number;
	  }>
	| InvalidInput;

export type SolverOptions<State> = Readonly<{
	budget?: StepBudget;
	continuation?: SolverContinuation<State>;
}>;

export type SolverTransition<Output> =
	| { status: 'continue' }
	| { status: 'resolved'; output: Output }
	| { status: 'unsatisfiable'; message: string }
	| { status: 'budget-exhausted' }
	| InvalidInput;

type Solver<Live, Saved, Output> = {
	setup(): Live;
	restore(saved: Saved): Live;
	save(state: Live): Saved;
	advance(state: Live, random: Random): SolverTransition<Output>;
};

export const defaultBudget: StepBudget = {
	stepLimit: defaults.constraintStepLimit,
	sliceSteps: defaults.constraintSliceSteps
};

export function invalidInput(code: SolverErrorCode, message: string): InvalidInput {
	return { status: 'invalid-input', code, message };
}

function validBudget(budget: StepBudget) {
	return (
		isRecord(budget) &&
		isCount(budget.stepLimit) &&
		isCount(budget.sliceSteps) &&
		budget.sliceSteps > 0 &&
		budget.sliceSteps <= budget.stepLimit
	);
}

function checksum(data: Omit<SolverContinuation<unknown>, 'checksum'>): number {
	const text = JSON.stringify(data);
	let hash = /* Exact arithmetic: FNV-1a offset basis. */ 0x811c9dc5;
	for (let index = 0; index < text.length; index++)
		hash = Math.imul(
			hash ^ text.charCodeAt(index),
			/* Exact arithmetic: FNV-1a prime. */ 0x01000193
		);
	return hash >>> 0;
}

function readState<Live, Saved, Output>(
	solver: Solver<Live, Saved, Output>,
	saved: SolverContinuation<Saved> | undefined,
	inputKey: string,
	random: Random
) {
	if (saved === undefined)
		return {
			state: solver.setup(),
			totalSteps: /* Exact arithmetic: no steps before setup ends. */ 0
		};
	const { checksum: expected, ...data } = saved;
	if (
		data.format !== 'constraint-solver/1' ||
		data.inputKey !== inputKey ||
		checksum(data) !== expected
	)
		throw new TypeError('Expected an intact checkpoint for the same inputs');
	if (!isCount(data.totalSteps)) throw new TypeError('Invalid checkpoint step count');
	random.state = data.randomState;
	return { state: solver.restore(data.state), totalSteps: data.totalSteps };
}

export function resolveSlice<Live, Saved, Output>(
	solver: Solver<Live, Saved, Output>,
	inputKey: string,
	rng: Random,
	options: SolverOptions<Saved>
): SolverResult<Output, Saved> {
	const budget = options.budget === undefined ? defaultBudget : options.budget;
	if (!validBudget(budget))
		return invalidInput(
			'invalid-budget',
			'Expected positive safe-integer limits with sliceSteps at most stepLimit'
		);
	const random = rng.copy();
	let start;
	try {
		start = readState(solver, options.continuation, inputKey, random);
	} catch (error) {
		return invalidInput(
			'invalid-continuation',
			error instanceof Error ? error.message : String(error)
		);
	}
	return advanceSlice(solver, start, budget, inputKey, random);
}

function advanceSlice<Live, Saved, Output>(
	solver: Solver<Live, Saved, Output>,
	{ state, totalSteps }: { state: Live; totalSteps: number },
	budget: StepBudget,
	inputKey: string,
	random: Random
): SolverResult<Output, Saved> {
	if (totalSteps > budget.stepLimit)
		return invalidInput('invalid-budget', 'Step limit precedes the checkpoint');
	const allowance = Math.min(budget.stepLimit - totalSteps, budget.sliceSteps);
	let stepsUsed = 0;
	while (stepsUsed < allowance) {
		const result = solver.advance(state, random);
		if (result.status === 'budget-exhausted')
			return suspend(
				'budget-exhausted',
				stepsUsed,
				totalSteps,
				inputKey,
				random,
				solver.save(state)
			);
		stepsUsed++;
		if (result.status === 'invalid-input') return result;
		if (result.status !== 'continue') return { ...result, stepsUsed };
	}
	const status = totalSteps + stepsUsed === budget.stepLimit ? 'budget-exhausted' : 'paused';
	return suspend(status, stepsUsed, totalSteps, inputKey, random, solver.save(state));
}

function suspend<Saved>(
	status: 'paused' | 'budget-exhausted',
	stepsUsed: number,
	totalSteps: number,
	inputKey: string,
	random: Random,
	state: Saved
): SolverResult<never, Saved> {
	const data = {
		format: 'constraint-solver/1' as const,
		inputKey,
		randomState: random.state,
		totalSteps: totalSteps + stepsUsed,
		state
	};
	return { status, stepsUsed, continuation: { ...data, checksum: checksum(data) } };
}
