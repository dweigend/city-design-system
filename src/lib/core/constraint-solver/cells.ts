import { defaults } from '../../../config/constraint-solver';
import type { Random, RandomState } from '../random';
import { addBit, bitIndices, createBits, equalBits, hasBit, intersects } from './bit-set';
import { readCellGraph, type CellConstraintGraph, type CompiledCellGraph } from './cell-graph';
import { restoreCells, saveCells, type LiveCells, type SavedCells } from './cell-state';
import {
	readCompiledGrammar,
	type AssemblyGrammar,
	type AssemblyGrammarSpec,
	type CompiledGrammar
} from './grammar';
import {
	invalidInput,
	resolveSlice,
	type SolverOptions,
	type SolverTransition,
	type SolverResult
} from './slice';
import { isCount, isRecord } from './validation';
import { effectiveCount, isTie, sampleIndex } from './weights';

export type CellConstraintOptions = SolverOptions<SavedCells> &
	Readonly<{ maxBacktrackingDepth?: number }>;
export type CellAssignment = Readonly<{ cellId: string; archetypeId: string }>;
export type CellResolution = Readonly<{
	assignments: readonly CellAssignment[];
	excludedCellIds: readonly string[];
	randomState: RandomState;
}>;

function setDomain(graph: CompiledCellGraph, state: LiveCells, cell: number, domain: Uint32Array) {
	state.domains[cell] = domain;
	for (const arc of graph.watchers[cell]) state.pending.add(arc);
}

function revise(graph: CompiledCellGraph, state: LiveCells, index: number) {
	const { cell, neighbor, support } = graph.arcs[index];
	const domain = state.domains[cell];
	const target = state.domains[neighbor];
	const revised = new Uint32Array(domain.length);
	for (const archetype of bitIndices(domain)) {
		const row = support.get(archetype);
		const allowed =
			row !== undefined && (cell === neighbor ? hasBit(row, archetype) : intersects(row, target));
		if (allowed) addBit(revised, archetype);
	}
	if (equalBits(domain, revised)) return;
	if (revised.some((word) => word !== 0)) setDomain(graph, state, cell, revised);
	else state.hasContradiction = true;
}

function readDecision(domains: LiveCells['domains'], weights: readonly number[]) {
	const candidates: { cell: number; remaining: number[]; entropy: number }[] = [];
	let minimum = Infinity;
	for (const [cell, domain] of domains.entries()) {
		const remaining = [...bitIndices(domain)];
		if (remaining.length === 1) continue;
		const entropy = effectiveCount(remaining.map((index) => weights[index]));
		minimum = Math.min(minimum, entropy);
		candidates.push({ cell, remaining, entropy });
	}
	return candidates.find(({ entropy }) => isTie(entropy, minimum));
}

function restrict(graph: CompiledCellGraph, state: LiveCells, cell: number, archetype: number) {
	const singleton = new Uint32Array(state.domains[cell].length);
	addBit(singleton, archetype);
	setDomain(graph, state, cell, singleton);
}

function sampleDecision(
	graph: CompiledCellGraph,
	state: LiveCells,
	random: Random,
	weights: readonly number[]
) {
	const decision = state.decisions.at(-1);
	if (!decision) return false;
	const index = sampleIndex(
		decision.remaining.map((index) => weights[index]),
		random
	);
	const [archetype] = decision.remaining.splice(index, 1);
	if (decision.remaining.length === 0) state.decisions.pop();
	restrict(graph, state, decision.cell, archetype);
	return true;
}

function backtrack(
	graph: CompiledCellGraph,
	state: LiveCells,
	random: Random,
	weights: readonly number[]
) {
	const decision = state.decisions.at(-1);
	if (!decision)
		return { status: 'unsatisfiable', message: 'No assignment satisfies the cell graph' } as const;
	state.domains = decision.domains.slice();
	state.pending.clear();
	state.hasContradiction = false;
	sampleDecision(graph, state, random, weights);
	return { status: 'continue' } as const;
}

function createSolver(
	graph: CompiledCellGraph,
	{ grammar, weights }: CompiledGrammar,
	depth: number
) {
	return {
		setup(): LiveCells {
			const full = createBits(weights.length);
			weights.forEach((_, index) => addBit(full, index));
			const domains = graph.frozen.map((archetype) => {
				if (archetype === undefined) return full;
				const singleton = createBits(weights.length);
				addBit(singleton, archetype);
				return singleton;
			});
			const pending = new Set(graph.arcs.keys());
			return { domains, pending, decisions: [], hasContradiction: false };
		},
		restore: restoreCells,
		save: saveCells,
		advance(state: LiveCells, random: Random): SolverTransition<CellResolution> {
			if (state.hasContradiction) return backtrack(graph, state, random, weights);
			const pending = state.pending.values().next();
			if (!pending.done) {
				state.pending.delete(pending.value);
				revise(graph, state, pending.value);
				return { status: 'continue' } as const;
			}
			const decision = readDecision(state.domains, weights);
			if (!decision)
				return {
					status: 'resolved',
					output: readResolution(graph, grammar, state, random)
				} as const;
			if (state.decisions.length >= depth) return { status: 'budget-exhausted' } as const;
			state.decisions.push({
				cell: decision.cell,
				remaining: decision.remaining,
				domains: state.domains.slice()
			});
			sampleDecision(graph, state, random, weights);
			return { status: 'continue' } as const;
		}
	};
}

function readResolution(
	graph: CompiledCellGraph,
	grammar: AssemblyGrammar,
	state: LiveCells,
	random: Random
): CellResolution {
	return {
		assignments: graph.cells.map(({ id }, cell) => {
			// A resolved domain has exactly one bit, maintained by propagation and backtracking.
			const [index] = bitIndices(state.domains[cell]);
			return { cellId: id, archetypeId: grammar.archetypes[index].id };
		}),
		excludedCellIds: graph.excluded,
		randomState: random.state
	};
}

/** Resolves a discrete cell graph using weighted bit-set propagation and bounded backtracking.
 * Inputs are unordered. Cells and archetypes are ordered by UTF-16 ID and entropy ties use cell ID.
 * A step revises one arc, makes or retries one choice, or reports completion or contradiction.
 * Excluded cells and their incident constraints are deleted. Frozen cells can only keep their
 * declared archetype. The solver copies the RNG and returns detached data. Resume with the same
 * graph and grammar and a checkpoint in options. The saved RNG takes precedence on resume.
 * Omitted limits use the constraint-solver configuration.
 * Work and depth limits may be raised on resume. Invalid graph, grammar or limits return codes. */
export function resolveCellConstraints(
	graph: CellConstraintGraph,
	grammar: AssemblyGrammar,
	rng: Random,
	options: CellConstraintOptions = {}
): SolverResult<CellResolution, SavedCells> {
	return resolveCellSpec(graph, grammar, rng, options);
}

export function resolveCellSpec(
	graph: CellConstraintGraph,
	grammar: AssemblyGrammarSpec,
	rng: Random,
	options: CellConstraintOptions
): SolverResult<CellResolution, SavedCells> {
	if (!isRecord(options)) return invalidInput('invalid-budget', 'Expected cell solver options');
	const defined = readCompiledGrammar(grammar);
	if (!defined.ok) return invalidInput(defined.code, defined.message);
	const compiled = readCellGraph(graph, defined.value);
	if (compiled.status !== 'ready') return compiled;
	const depth =
		options.maxBacktrackingDepth === undefined
			? defaults.constraintMaxBacktrackingDepth
			: options.maxBacktrackingDepth;
	if (!isCount(depth))
		return invalidInput('invalid-budget', 'Expected a nonnegative safe-integer backtracking depth');
	const solver = createSolver(compiled, defined.value, depth);
	return resolveSlice(solver, compiled.inputKey, rng, options);
}
