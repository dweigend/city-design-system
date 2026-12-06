import type { Advance, AdvanceResult, NodeExecutionContext, Op, Result } from '../dataflow';
import { Random } from '../random';
import type { CellConstraintGraph } from './cell-graph';
import type { SavedCells } from './cell-state';
import { resolveCellSpec, type CellResolution } from './cells';
import { defineAssemblyGrammar, type AssemblyGrammarSpec } from './grammar';
import type {
	AssemblyFieldReader,
	PortAssemblyOptions,
	PortState,
	SeedAssemblyPort
} from './port-input';
import { resolvePortAssembly, type PortAssembly } from './ports';
import {
	defaultBudget,
	type SolverContinuation,
	type SolverErrorCode,
	type SolverResult
} from './slice';

export type ConstraintSolverParameters = Readonly<{
	grammar: AssemblyGrammarSpec;
	maxBacktrackingDepth?: number;
}>;
type OpError = SolverErrorCode | 'unsatisfiable' | 'budget-exhausted';
type Checkpoint = SolverContinuation<SavedCells>;
type CellOp = Op<
	CellConstraintGraph,
	CellResolution,
	ConstraintSolverParameters,
	OpError,
	Checkpoint
>;
type PortCallbacks = Pick<PortAssemblyOptions, 'conflicts' | 'revision'> &
	Readonly<{ fieldReader: AssemblyFieldReader }>;

export type PortAssemblyParameters = Readonly<{
	grammar: AssemblyGrammarSpec;
	placementCount?: number;
}>;
type PortCheckpoint = SolverContinuation<PortState>;
type PortOp = Op<
	readonly SeedAssemblyPort[],
	PortAssembly,
	PortAssemblyParameters,
	OpError,
	PortCheckpoint
>;
const directBudget = { ...defaultBudget, sliceSteps: defaultBudget.stepLimit };

// Dataflow recreates parameter records on each call. The run key includes their content.
function createGrammarReader() {
	type Entry = { inputRevision: string; result: ReturnType<typeof defineAssemblyGrammar> };
	const byNode = new Map<string, Entry>();
	return (spec: AssemblyGrammarSpec, { runKey }: NodeExecutionContext) => {
		const { nodeId, inputRevision } = runKey;
		const cached = byNode.get(nodeId);
		if (cached?.inputRevision === inputRevision) return cached.result;
		const result = defineAssemblyGrammar(spec);
		byNode.set(nodeId, { inputRevision, result });
		return result;
	};
}

function invalidParameters() {
	return {
		ok: false,
		code: 'invalid-grammar',
		message: 'Expected solver parameters with a grammar'
	} as const;
}

function readRun<Output, State>(
	result: SolverResult<Output, State>,
	budgetMessage: string
): Result<Output, OpError> {
	switch (result.status) {
		case 'resolved':
			return { ok: true, value: result.output };
		case 'invalid-input':
			return { ok: false, code: result.code, message: result.message };
		case 'unsatisfiable':
			return { ok: false, code: result.status, message: result.message };
		case 'paused':
		case 'budget-exhausted':
			return { ok: false, code: 'budget-exhausted', message: budgetMessage };
	}
}

function readAdvance<Output, State>(
	result: SolverResult<Output, State>
): AdvanceResult<Output, SolverContinuation<State>, OpError> {
	switch (result.status) {
		case 'resolved':
			return { status: 'complete', output: result.output, stepsUsed: result.stepsUsed };
		case 'paused':
		case 'budget-exhausted':
			return {
				status: result.status,
				continuation: result.continuation,
				stepsUsed: result.stepsUsed
			};
		case 'invalid-input':
			return { status: 'error', code: result.code, message: result.message };
		case 'unsatisfiable':
			return { status: 'error', code: result.status, message: result.message };
	}
}

function asAdvanceError({ code, message }: { code: OpError; message: string }) {
	return { status: 'error', code, message } as const;
}

function runCellOp(
	graph: CellConstraintGraph,
	parameters: ConstraintSolverParameters
): Result<CellResolution, OpError> {
	if (!parameters) return invalidParameters();
	return readRun(
		resolveCellSpec(graph, parameters.grammar, Random.create(), {
			budget: directBudget,
			maxBacktrackingDepth: parameters.maxBacktrackingDepth
		}),
		'Cell solver reached its step or backtracking limit'
	);
}

/** Defines the versioned cell solver operation with one `graph` input and one `resolution` output.
 * Pass grammar and optional backtracking depth as node parameters. Graph runs use the
 * `cell-constraints` stream derived from the node context. Direct Op.run uses the default seed
 * and cumulative limit and returns declared failures. Graph slicing uses the supplied budget. */
export function defineConstraintSolverOp(): CellOp {
	const readGrammar = createGrammarReader();
	const advance: Advance<
		CellConstraintGraph,
		ConstraintSolverParameters,
		CellResolution,
		Checkpoint
	> = (graph, parameters, continuation, budget, context) => {
		if (!parameters) return asAdvanceError(invalidParameters());
		const grammar = readGrammar(parameters.grammar, context);
		if (!grammar.ok) return asAdvanceError(grammar);
		return readAdvance(
			resolveCellSpec(graph, grammar.value, context.deriveRandom('cell-constraints'), {
				continuation,
				budget,
				maxBacktrackingDepth: parameters.maxBacktrackingDepth
			})
		);
	};
	return {
		id: 'resolve-cell-constraints',
		version: '1',
		ports: { inputs: ['graph'], outputs: ['resolution'] },
		run: runCellOp,
		advance
	};
}

/** Defines the port assembly operation with one `seedPorts` input and one `assembly` output.
 * Bind pure value-based callbacks (comparing endpoints by `archetypeId`, `portId` and open-port
 * `id`, never object identity) in the registry and change their revision when behavior changes.
 * Node parameters carry the grammar and optional placement count as JSON data.
 * Graph runs use the `port-assembly` stream derived from the node context. */
export function definePortAssemblyOp({ fieldReader, conflicts, revision }: PortCallbacks): PortOp {
	const readGrammar = createGrammarReader();
	return {
		id: 'resolve-port-assembly',
		version: '1/' + revision,
		ports: { inputs: ['seedPorts'], outputs: ['assembly'] },
		run(seedPorts, parameters) {
			if (!parameters) return invalidParameters();
			return readRun(
				resolvePortAssembly(seedPorts, parameters.grammar, fieldReader, Random.create(), {
					revision,
					conflicts,
					placementCount: parameters.placementCount,
					budget: directBudget
				}),
				'Port assembly reached its step limit'
			);
		},
		advance(seedPorts, parameters, continuation, budget, context) {
			if (!parameters) return asAdvanceError(invalidParameters());
			const grammar = readGrammar(parameters.grammar, context);
			if (!grammar.ok) return asAdvanceError(grammar);
			return readAdvance(
				resolvePortAssembly(
					seedPorts,
					grammar.value,
					fieldReader,
					context.deriveRandom('port-assembly'),
					{ revision, conflicts, placementCount: parameters.placementCount, continuation, budget }
				)
			);
		}
	};
}
