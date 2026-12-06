import { defaults } from '../../../config/organic-growth';
import type { Op, PortSpec, StepBudget } from '../../core/dataflow';
import { Random } from '../../core/random';

export type FrontierParameters<F> = Readonly<{
	version: 'organic-growth/1';
	budget: number;
	frontier: readonly F[];
}>;

type Cursor<S> = Readonly<{ version: 'organic-frontier/1'; next: number; state: S }>;
type Progress<F> = Readonly<{ stepsUsed: number; remaining: readonly F[] }>;
function readCursor<S>(saved: Cursor<S> | undefined, start: () => S): Cursor<S> {
	return (
		saved ?? {
			version: 'organic-frontier/1',
			next: /* Exact arithmetic: initial frontier index. */ 0,
			state: start()
		}
	);
}

const unlimited: StepBudget = {
	stepLimit: Number.MAX_SAFE_INTEGER,
	sliceSteps: Number.MAX_SAFE_INTEGER
};

type FrontierRule<I, F, S, O, P extends FrontierParameters<F>> = Readonly<{
	inputs?: readonly PortSpec[];
	outputs: readonly PortSpec[];
	start: (input: I, params: P) => S;
	order?: (values: readonly F[], input: I) => readonly F[];
	key: (value: F) => string;
	randomKey?: (value: F) => string;
	validateParams?: (params: P) => void;
	validate?: (value: F) => void;
	checkpoint?: Op<I, O, P>['checkpoint'];
	step: (state: S, value: F, input: I, params: P, random: Random) => S;
	finish: (state: S, progress: Progress<F>, input: I) => O;
}>;

function validateFrontier<F>(params: FrontierParameters<F>, key: (value: F) => string) {
	if (params?.version !== 'organic-growth/1' || !Array.isArray(params.frontier))
		throw new RangeError('Expected an organic-growth/1 frontier');
	const { budget } = params;
	if (!Number.isSafeInteger(budget) || budget < 0 || budget > defaults.organicBudgetMaximum)
		throw new RangeError('Invalid organic frontier budget');
	const keys = params.frontier.map(key);
	if (
		keys.some((item) => typeof item !== 'string' || !item.trim()) ||
		new Set(keys).size !== keys.length
	)
		throw new RangeError('An organic frontier needs distinct nonblank addresses');
}

function frontierOp<I, F, S, O, P extends FrontierParameters<F>, Id extends string>(
	id: Id,
	rule: FrontierRule<I, F, S, O, P>
) {
	type Advance = NonNullable<Op<I, O, P, string, Cursor<S>>['advance']>;
	const key = rule.randomKey ?? rule.key;
	const order = rule.order ?? ((values: readonly F[]) => values);
	const advance: Advance = (input, params, saved, budget, context) => {
		if (!saved) {
			validateFrontier(params, rule.key);
			rule.validateParams?.(params);
			if (rule.validate) params.frontier.forEach(rule.validate);
		}
		const frontier = order(params.frontier, input);
		const limit = Math.min(frontier.length, params.budget);
		const cursor = readCursor(saved, () => rule.start(input, params));
		const start = cursor.next;
		const stepsUsed = Math.min(limit - start, budget.sliceSteps, budget.stepLimit - start);
		let state = cursor.state;
		const next = start + stepsUsed;
		for (let index = start; index < next; index++) {
			const item = frontier[index];
			state = rule.step(state, item, input, params, context.deriveRandom(key(item)));
		}
		if (next === limit)
			return {
				status: 'complete',
				stepsUsed,
				output: rule.finish(state, { stepsUsed: next, remaining: frontier.slice(next) }, input)
			};
		const continuation = { version: 'organic-frontier/1' as const, state, next };
		return {
			status: next === budget.stepLimit ? 'budget-exhausted' : 'paused',
			continuation,
			stepsUsed
		};
	};
	const inputs = rule.inputs ?? [];
	return {
		id,
		version: '1',
		ports: {
			inputs: inputs.map(({ name }) => name),
			outputs: rule.outputs.map(({ name }) => name)
		},
		portSpecs: { inputs, outputs: rule.outputs },
		advance,
		...(rule.checkpoint && { checkpoint: rule.checkpoint }),
		run(input, params) {
			const random = Random.create();
			const result = advance(input, params, undefined, unlimited, {
				runKey: { nodeId: id, inputRevision: '', generatorVersion: '1', seed: random.seed },
				deriveRandom: (key) => random.derive(key)
			});
			if (result.status !== 'complete') throw new RangeError('Unfinished organic frontier');
			return { ok: true, value: result.output };
		}
	} satisfies Op<I, O, P, string, Cursor<S>>;
}

export function createFrontierOp<
	I,
	F,
	S,
	O,
	P extends FrontierParameters<F> = FrontierParameters<F>
>() {
	return <Id extends string>(id: Id, rule: FrontierRule<I, F, S, O, P>) => frontierOp(id, rule);
}
