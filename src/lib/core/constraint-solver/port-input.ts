import { defaults } from '../../../config/constraint-solver';
import type { CompiledGrammar, PortReference } from './grammar';
import { invalidInput, type SolverOptions } from './slice';
import { compareId, isCount, isId, isList, isRecord } from './validation';

export type SeedAssemblyPort = PortReference & Readonly<{ id: string }>;
export type OpenAssemblyPort = SeedAssemblyPort & Readonly<{ placementIndex?: number }>;
export type AssemblyCandidate = Readonly<{ from: OpenAssemblyPort; to: PortReference }>;
export type AssemblyPlacement = AssemblyCandidate & Readonly<{ index: number }>;
export type AssemblyFieldReader = (
	candidate: AssemblyCandidate,
	placements: readonly AssemblyPlacement[]
) => number;
export type AssemblyConflict = (
	candidate: AssemblyCandidate,
	placements: readonly AssemblyPlacement[]
) => boolean;

export type PortState = {
	frontier: OpenAssemblyPort[];
	placements: AssemblyPlacement[];
	frontierCursor: number;
	ruleCursor: number;
	eligible: { candidate: AssemblyCandidate; score: number }[];
};

export type PortAssemblyOptions = SolverOptions<PortState> &
	Readonly<{
		placementCount?: number;
		revision: string;
		conflicts: AssemblyConflict;
	}>;

function readSeeds(seeds: readonly SeedAssemblyPort[], compiled: CompiledGrammar) {
	if (!isList(seeds)) return;
	const ids = new Set<string>();
	const frontier: OpenAssemblyPort[] = [];
	for (const seed of seeds) {
		if (!isRecord(seed) || !isId(seed.id) || !isId(seed.archetypeId) || !isId(seed.portId)) return;
		const { id, archetypeId, portId } = seed;
		if (ids.has(id) || !compiled.hasPort({ archetypeId, portId })) return;
		ids.add(id);
		frontier.push(Object.freeze({ id, archetypeId, portId }));
	}
	return frontier.sort((a, b) => compareId(a.id, b.id));
}

function readOptions(options: PortAssemblyOptions | undefined) {
	if (!isRecord(options) || !isId(options.revision) || typeof options.conflicts !== 'function')
		return;
	const placementCount =
		options.placementCount === undefined
			? defaults.constraintDefaultPlacementCount
			: options.placementCount;
	if (isCount(placementCount)) return { ...options, placementCount };
}

export function readPortInput(
	seeds: readonly SeedAssemblyPort[],
	compiled: CompiledGrammar,
	fieldReader: AssemblyFieldReader,
	options?: PortAssemblyOptions
) {
	const settings = readOptions(options);
	if (!settings)
		return invalidInput(
			'invalid-assembly-options',
			'Expected a conflict predicate, callback revision and nonnegative placement count'
		);
	if (typeof fieldReader !== 'function')
		return invalidInput('invalid-field', 'Expected an assembly field reader');
	const frontier = readSeeds(seeds, compiled);
	if (!frontier)
		return invalidInput(
			'invalid-port',
			'Expected unique seed port IDs and declared archetype ports'
		);
	let prefix = 'assembly:';
	while (frontier.some(({ id }) => id.startsWith(prefix))) prefix += ':';
	return {
		status: 'ready' as const,
		settings,
		frontier,
		prefix,
		inputKey: JSON.stringify([
			'port-assembly/1',
			compiled.grammar,
			frontier,
			settings.placementCount,
			settings.revision
		])
	};
}

export type CompiledPortInput = Extract<ReturnType<typeof readPortInput>, { status: 'ready' }>;
