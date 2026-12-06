import type { Random, RandomState } from '../random';
import {
	portKey,
	readCompiledGrammar,
	type AssemblyGrammarSpec,
	type CompiledGrammar
} from './grammar';
import {
	readPortInput,
	type AssemblyCandidate,
	type AssemblyConflict,
	type AssemblyFieldReader,
	type AssemblyPlacement,
	type CompiledPortInput,
	type OpenAssemblyPort,
	type PortAssemblyOptions,
	type PortState,
	type SeedAssemblyPort
} from './port-input';
import { restorePorts } from './port-state';
import { invalidInput, resolveSlice, type SolverResult } from './slice';
import { compareId } from './validation';
import { isTie, sampleIndex } from './weights';

const firstPort = /* Exact arithmetic: frontier indices are zero-based. */ 0;
const firstRule = /* Exact arithmetic: rule indices are zero-based. */ 0;

export type PortAssembly = Readonly<{
	placements: readonly AssemblyPlacement[];
	openPorts: readonly OpenAssemblyPort[];
	randomState: RandomState;
}>;

function fieldScore(
	candidate: AssemblyCandidate,
	state: PortState,
	fieldReader: AssemblyFieldReader
) {
	try {
		const score = fieldReader(candidate, state.placements);
		if (Number.isFinite(score) && score >= 0) return { score };
		return invalidInput('invalid-field', 'Expected a finite nonnegative field score');
	} catch (error) {
		return invalidInput('invalid-field', error instanceof Error ? error.message : String(error));
	}
}

function conflict(candidate: AssemblyCandidate, state: PortState, conflicts: AssemblyConflict) {
	try {
		const blocked = conflicts(candidate, state.placements);
		if (typeof blocked === 'boolean') return { blocked };
		return invalidInput('invalid-conflict', 'Expected a boolean conflict decision');
	} catch (error) {
		return invalidInput('invalid-conflict', error instanceof Error ? error.message : String(error));
	}
}

function scanPort(
	state: PortState,
	input: CompiledPortInput,
	compiled: CompiledGrammar,
	from: OpenAssemblyPort,
	fieldReader: AssemblyFieldReader
) {
	const targets = compiled.targetsBySource.get(portKey(from));
	const to = targets?.[state.ruleCursor];
	if (!to) {
		state.frontierCursor++;
		state.ruleCursor = firstRule;
		return { status: 'continue' } as const;
	}
	const candidate = Object.freeze({ from, to });
	const field = fieldScore(candidate, state, fieldReader);
	if ('status' in field) return field;
	if (field.score > 0) {
		const result = conflict(candidate, state, input.settings.conflicts);
		if ('status' in result) return result;
		if (!result.blocked) state.eligible.push({ candidate, score: field.score });
	}
	state.ruleCursor++;
	return { status: 'continue' } as const;
}

function attach(
	state: PortState,
	input: CompiledPortInput,
	archetypes: CompiledGrammar['archetypesById'],
	random: Random
) {
	if (state.eligible.length === 0)
		return {
			status: 'unsatisfiable',
			message: 'No eligible attachment reaches the requested placement count'
		} as const;
	let maximum = 0;
	for (const { score } of state.eligible) maximum = Math.max(maximum, score);
	const tied = state.eligible.filter(({ score }) => isTie(score, maximum));
	// All targets come from grammar rules whose archetype references were validated.
	const matching = tied.map(({ candidate }) => ({
		candidate,
		archetype: archetypes.get(
			candidate.to.archetypeId
		) as CompiledGrammar['grammar']['archetypes'][number]
	}));
	const weights = matching.map(({ archetype }) => archetype.weight);
	const { candidate, archetype } = matching[sampleIndex(weights, random)];
	const index = state.placements.length;
	state.placements.push(Object.freeze({ ...candidate, index }));
	state.frontier = state.frontier.filter(({ id }) => id !== candidate.from.id);
	for (const port of archetype.ports) {
		if (port.id === candidate.to.portId) continue;
		state.frontier.push(
			Object.freeze({
				id: input.prefix + JSON.stringify([index, port.id]),
				archetypeId: candidate.to.archetypeId,
				portId: port.id,
				placementIndex: index
			})
		);
	}
	state.frontier.sort((a, b) => compareId(a.id, b.id));
	state.frontierCursor = firstPort;
	state.ruleCursor = firstRule;
	state.eligible = [];
	return { status: 'continue' } as const;
}

function createSolver(
	input: CompiledPortInput,
	compiled: CompiledGrammar,
	fieldReader: AssemblyFieldReader
) {
	return {
		setup(): PortState {
			return {
				frontier: input.frontier,
				placements: [],
				frontierCursor: firstPort,
				ruleCursor: firstRule,
				eligible: []
			};
		},
		restore: (state: PortState) => restorePorts(state, compiled),
		save: (state: PortState) => state,
		advance(state: PortState, random: Random) {
			if (state.placements.length === input.settings.placementCount)
				return { status: 'resolved', output: readAssembly(state, random) } as const;
			const from = state.frontier[state.frontierCursor];
			if (from) return scanPort(state, input, compiled, from, fieldReader);
			return attach(state, input, compiled.archetypesById, random);
		}
	};
}

function readAssembly(state: PortState, random: Random): PortAssembly {
	return { placements: state.placements, openPorts: state.frontier, randomState: random.state };
}

/** Grows a discrete attachment sequence from unordered seed ports. Each step reads one candidate,
 * advances the frontier cursor, attaches one module, or reports termination. Candidates are
 * visited by open-port ID, then target-port ID and archetype ID. Zero scores block placement.
 * The highest positive score wins, with weighted sampling among ties. A blocked frontier is
 * unsatisfiable for the current greedy assembly. The RNG is copied. Callback candidates,
 * placements and their endpoints are immutable value records. Callbacks must compare endpoints
 * by their stable string keys (`archetypeId`, `portId`, and `id` on open ports) rather than
 * JavaScript object identity (`===`) against external grammar instances, so resuming with an
 * equivalent or JSON-cloned grammar remains bit-identical (PD-8). Within a compiled grammar
 * instance, targets reuse frozen endpoint references across restores.
 * Supply a conflict predicate and a revision for both pure callbacks. Resume with equivalent
 * seeds, grammar, placement count and value-equivalent callback behavior, and the same callback
 * revision. The saved RNG takes precedence on resume. The default requests one placement.
 * Invalid inputs and callback failures return declared codes. */
export function resolvePortAssembly(
	seedPorts: readonly SeedAssemblyPort[],
	grammar: AssemblyGrammarSpec,
	fieldReader: AssemblyFieldReader,
	rng: Random,
	options?: PortAssemblyOptions
): SolverResult<PortAssembly, PortState> {
	const defined = readCompiledGrammar(grammar);
	if (!defined.ok) return invalidInput(defined.code, defined.message);
	const input = readPortInput(seedPorts, defined.value, fieldReader, options);
	if (input.status !== 'ready') return input;
	return resolveSlice(
		createSolver(input, defined.value, fieldReader),
		input.inputKey,
		rng,
		input.settings
	);
}
