import {
	readPortConflicts,
	validateCellGraph,
	validatePortCells,
	type ConstraintSolveParameters
} from './constraint-input';
import {
	defineAssemblyGrammar,
	resolveCellConstraints,
	resolvePortAssembly,
	type CellResolution,
	type PortAssembly
} from '../../core/constraint-solver';
import type { Advance, AdvanceResult, Op, StepBudget } from '../../core/dataflow';
import { Random } from '../../core/random';
import {
	applyConstraintEdits,
	type ConstraintInput,
	type OccupancyDelta
} from './constraint-edits';
import type { Occupancy } from '../../domain/module-body';

type Grammar = Extract<ReturnType<typeof defineAssemblyGrammar>, { ok: true }>['value'];
type CellCheckpoint = NonNullable<Parameters<typeof resolveCellConstraints>[3]>['continuation'];
type PortCheckpoint = NonNullable<Parameters<typeof resolvePortAssembly>[4]>['continuation'];
type Checkpoint =
	{ mode: 'cells'; value: CellCheckpoint } | { mode: 'ports'; value: PortCheckpoint };
type Execution = Readonly<{ rng: Random; node: string; budget?: StepBudget }>;
type Resolution = { cells: CellResolution } | { assembly: PortAssembly };
type Output = Readonly<{
	occupancy: Occupancy;
	delta: readonly OccupancyDelta[];
	resolution: Resolution;
}>;
const error = (code: string, message: string) => ({ status: 'error' as const, code, message });

function runCells(
	input: ConstraintInput,
	params: Extract<ConstraintSolveParameters, { mode: 'cells' }>,
	grammar: Grammar,
	{ rng, node, budget }: Execution,
	continuation?: CellCheckpoint
): AdvanceResult<Output, Checkpoint> {
	validateCellGraph(input, params.graph);
	const result = resolveCellConstraints(params.graph, grammar, rng, {
		budget,
		continuation,
		maxBacktrackingDepth: params.maxBacktrackingDepth
	});
	if (result.status !== 'resolved') return interrupted(result, 'cells');
	const frozen = new Set(
		params.graph.cells
			.filter(({ frozenArchetypeId }) => frozenArchetypeId !== undefined)
			.map(({ id }) => id)
	);
	const output = applyConstraintEdits(
		input,
		result.output.assignments,
		result.output.excludedCellIds,
		frozen,
		params,
		node
	);
	return {
		status: 'complete',
		stepsUsed: result.stepsUsed,
		output: { ...output, resolution: { cells: result.output } }
	};
}

function runPorts(
	input: ConstraintInput,
	params: Extract<ConstraintSolveParameters, { mode: 'ports' }>,
	grammar: Grammar,
	{ rng, node, budget }: Execution,
	continuation?: PortCheckpoint
): AdvanceResult<Output, Checkpoint> {
	validatePortCells(input, params.cells);
	const result = resolvePortAssembly(
		params.seeds,
		grammar,
		({ to }) =>
			params.field && Object.hasOwn(params.field, to.archetypeId)
				? params.field[to.archetypeId]
				: 1,
		rng,
		{
			budget,
			continuation,
			placementCount: params.cells.length,
			revision: 'architecture-field/1',
			conflicts: readPortConflicts(input, params)
		}
	);
	if (result.status !== 'resolved') return interrupted(result, 'ports');
	const assignments = result.output.placements.map(({ index, to }) => ({
		cellId: params.cells[index],
		archetypeId: to.archetypeId
	}));
	const output = applyConstraintEdits(input, assignments, [], new Set(), params, node);
	return {
		status: 'complete',
		stepsUsed: result.stepsUsed,
		output: { ...output, resolution: { assembly: result.output } }
	};
}

type PartialResult = Exclude<
	ReturnType<typeof resolveCellConstraints> | ReturnType<typeof resolvePortAssembly>,
	{ status: 'resolved' }
>;
function interrupted(
	result: PartialResult,
	mode: Checkpoint['mode']
): AdvanceResult<Output, Checkpoint> {
	if (result.status === 'invalid-input') return error(result.code, result.message);
	if (result.status === 'unsatisfiable') return error(result.status, result.message);
	return { ...result, continuation: { mode, value: result.continuation } as Checkpoint };
}
function runMode(
	input: ConstraintInput,
	params: ConstraintSolveParameters,
	grammar: Grammar,
	execution: Execution,
	continuation?: Checkpoint
) {
	if (params.mode === 'cells')
		return runCells(
			input,
			params,
			grammar,
			execution,
			continuation?.mode === 'cells' ? continuation.value : undefined
		);
	return runPorts(
		input,
		params,
		grammar,
		execution,
		continuation?.mode === 'ports' ? continuation.value : undefined
	);
}
function solve(
	input: ConstraintInput,
	params: ConstraintSolveParameters,
	rng: Random,
	node: string,
	budget?: StepBudget,
	continuation?: Checkpoint
): AdvanceResult<Output, Checkpoint> {
	if (!params || !['cells', 'ports'].includes(params.mode))
		return error('invalid-parameters', 'Expected a cell or port constraint solve');
	if (continuation && params.mode !== continuation.mode)
		return error('invalid-continuation', 'Constraint mode changed on resume');
	const grammar = defineAssemblyGrammar(params.grammar);
	if (!grammar.ok) return error(grammar.code, grammar.message);
	try {
		return runMode(input, params, grammar.value, { rng, node, budget }, continuation);
	} catch (cause) {
		if (!(cause instanceof RangeError)) throw cause;
		return error('invalid-parameters', cause.message);
	}
}
const advance: Advance<ConstraintInput, ConstraintSolveParameters, Output, Checkpoint> = (
	input,
	params,
	state,
	budget,
	{ runKey, deriveRandom }
) => solve(input, params, deriveRandom('constraint-solve'), runKey.nodeId, budget, state);
export const constraintSolveOp = {
	id: 'constraint-solve' as const,
	version: '2',
	ports: { inputs: ['site', 'occupancy'], outputs: ['occupancy', 'delta', 'resolution'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' }
		],
		outputs: [
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'delta', kind: 'occupancy-delta' },
			{ name: 'resolution', kind: 'constraint-resolution' }
		]
	},
	advance,
	run(input, params) {
		const rng = Random.create();
		let result = solve(input, params, rng, 'constraint-solve');
		while (result.status === 'paused')
			result = solve(input, params, rng, 'constraint-solve', undefined, result.continuation);
		if (result.status === 'complete') return { ok: true, value: result.output };
		if (result.status === 'error') return { ok: false, code: result.code, message: result.message };
		return {
			ok: false,
			code: 'budget-exhausted',
			message: 'Architecture constraints reached their work limit'
		};
	}
} satisfies Op<ConstraintInput, Output, ConstraintSolveParameters, string, Checkpoint>;
