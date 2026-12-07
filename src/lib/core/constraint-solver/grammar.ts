import { createCellSupports } from './cell-support';
import { compareId, isId, isRecord, isList } from './validation';

export type ModulePort = Readonly<{ id: string; type: string; direction: string }>;
export type ModuleArchetype = Readonly<{
	id: string;
	weight: number;
	ports: readonly ModulePort[];
}>;
export type PortReference = Readonly<{ archetypeId: string; portId: string }>;
export type NeighborRule = Readonly<{ from: PortReference; to: PortReference }>;
export type AssemblyGrammarSpec = Readonly<{
	archetypes: readonly ModuleArchetype[];
	neighbors: readonly NeighborRule[];
}>;
export type AssemblyGrammar = AssemblyGrammarSpec & Readonly<{ format: 'assembly-grammar/1' }>;

type GrammarError = 'invalid-grammar' | 'invalid-archetype' | 'invalid-port' | 'invalid-neighbor';
type GrammarResult<T> =
	Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: GrammarError; message: string }>;

function validPort(value: unknown): value is ModulePort {
	return isRecord(value) && isId(value.id) && isId(value.type) && isId(value.direction);
}

function validArchetype(value: unknown): value is ModuleArchetype {
	return (
		isRecord(value) &&
		isId(value.id) &&
		typeof value.weight === 'number' &&
		Number.isFinite(value.weight) &&
		value.weight > 0 &&
		isList(value.ports)
	);
}

function validReference(value: unknown): value is PortReference {
	return isRecord(value) && isId(value.archetypeId) && isId(value.portId);
}

function validNeighbor(value: unknown): value is NeighborRule {
	return isRecord(value) && validReference(value.from) && validReference(value.to);
}

function copyPort({ id, type, direction }: ModulePort): ModulePort {
	return Object.freeze({ id, type, direction });
}

function compareReference(a: PortReference, b: PortReference) {
	return compareId(a.archetypeId, b.archetypeId) || compareId(a.portId, b.portId);
}

function invalidGrammar(code: GrammarError, message: string): GrammarResult<never> {
	return { ok: false, code, message };
}

function readArchetypes(values: readonly unknown[]): GrammarResult<ModuleArchetype[]> {
	const ids = new Set<string>();
	const archetypes: ModuleArchetype[] = [];
	for (const value of values) {
		if (!validArchetype(value) || ids.has(value.id))
			return invalidGrammar(
				'invalid-archetype',
				'Expected unique archetypes with positive finite weights'
			);
		const ports = value.ports.filter(validPort);
		if (
			ports.length !== value.ports.length ||
			new Set(ports.map(({ id }) => id)).size !== ports.length
		)
			return invalidGrammar('invalid-port', `Expected unique typed, directed ports on ${value.id}`);
		ids.add(value.id);
		archetypes.push(
			Object.freeze({
				id: value.id,
				weight: value.weight,
				ports: Object.freeze(ports.map(copyPort).sort((a, b) => compareId(a.id, b.id)))
			})
		);
	}
	return { ok: true, value: archetypes.sort((a, b) => compareId(a.id, b.id)) };
}

export function portKey({ archetypeId, portId }: PortReference) {
	return JSON.stringify([archetypeId, portId]);
}

function portsByReference(archetypes: readonly ModuleArchetype[]) {
	return new Map(
		archetypes.flatMap(({ id: archetypeId, ports }, archetypeIndex) =>
			ports.map(({ id: portId, direction }) => {
				const reference = Object.freeze({ archetypeId, portId });
				return [portKey(reference), { reference, portId, direction, archetypeIndex }] as const;
			})
		)
	);
}

function readNeighbors(
	values: readonly unknown[],
	ports: ReturnType<typeof portsByReference>
): GrammarResult<NeighborRule[]> {
	const keys = new Set<string>();
	const neighbors: NeighborRule[] = [];
	for (const value of values) {
		if (!validNeighbor(value))
			return invalidGrammar(
				'invalid-neighbor',
				'Expected two port references per directional rule'
			);
		const fromKey = portKey(value.from);
		const toKey = portKey(value.to);
		const from = ports.get(fromKey);
		const to = ports.get(toKey);
		const key = JSON.stringify([fromKey, toKey]);
		if (!from || !to || keys.has(key))
			return invalidGrammar('invalid-neighbor', 'Expected distinct rules between declared ports');
		keys.add(key);
		neighbors.push(Object.freeze({ from: from.reference, to: to.reference }));
	}
	return {
		ok: true,
		value: neighbors.sort(
			(a, b) => compareReference(a.from, b.from) || compareReference(a.to, b.to)
		)
	};
}

function targetsByPort(neighbors: readonly NeighborRule[]) {
	const targetsBySource = new Map<string, PortReference[]>();
	for (const { from, to } of neighbors) {
		const key = portKey(from);
		const targets = targetsBySource.get(key) ?? [];
		targets.push(to);
		targetsBySource.set(key, targets);
	}
	for (const targets of targetsBySource.values())
		targets.sort(
			(a, b) => compareId(a.portId, b.portId) || compareId(a.archetypeId, b.archetypeId)
		);
	return targetsBySource;
}

function createCompiledGrammar(
	grammar: AssemblyGrammar,
	ports: ReturnType<typeof portsByReference>
) {
	const archetypes = grammar.archetypes;
	const readPort = (reference: PortReference) => {
		const port = ports.get(portKey(reference));
		if (!port) throw new TypeError('Expected a declared grammar port');
		return port;
	};
	const rules = grammar.neighbors.map(({ from, to }) => ({
		from: readPort(from),
		to: readPort(to)
	}));
	return {
		grammar,
		archetypeIndices: new Map(archetypes.map(({ id }, index) => [id, index])),
		archetypesById: new Map(archetypes.map((archetype) => [archetype.id, archetype])),
		weights: archetypes.map(({ weight }) => weight),
		readPort,
		hasPort: (reference: PortReference) => ports.has(portKey(reference)),
		targetsBySource: targetsByPort(grammar.neighbors),
		cellSupports: createCellSupports(archetypes.length, rules)
	};
}

export type CompiledGrammar = ReturnType<typeof createCompiledGrammar>;
const compiledByGrammar = new WeakMap<AssemblyGrammarSpec, CompiledGrammar>();

export function readCompiledGrammar(spec: AssemblyGrammarSpec): GrammarResult<CompiledGrammar> {
	const compiled = compiledByGrammar.get(spec);
	if (compiled) return { ok: true, value: compiled };
	return compileGrammar(spec);
}

/** Validates, detaches and compiles unordered archetypes and directed port rules. Each rule explicitly
 * allows its ordered pair of ports, including pairs of different types. Ports may be unused.
 * A failure rejects the entire specification with a code. Cell assignments are validated
 * separately against the resulting grammar when a graph is resolved. */
export function defineAssemblyGrammar(spec: AssemblyGrammarSpec): GrammarResult<AssemblyGrammar> {
	const result = readCompiledGrammar(spec);
	return result.ok ? { ok: true, value: result.value.grammar } : result;
}

function compileGrammar(spec: AssemblyGrammarSpec): GrammarResult<CompiledGrammar> {
	if (
		!isRecord(spec) ||
		!isList(spec.archetypes) ||
		!isList(spec.neighbors) ||
		!spec.archetypes.length
	)
		return invalidGrammar(
			'invalid-grammar',
			'Expected a nonempty archetype list and a directional rule list'
		);
	const archetypes = readArchetypes(spec.archetypes);
	if (!archetypes.ok) return archetypes;
	const ports = portsByReference(archetypes.value);
	const neighbors = readNeighbors(spec.neighbors, ports);
	if (!neighbors.ok) return neighbors;
	const grammar: AssemblyGrammar = Object.freeze({
		format: 'assembly-grammar/1',
		archetypes: Object.freeze(archetypes.value),
		neighbors: Object.freeze(neighbors.value)
	});
	const compiled = createCompiledGrammar(grammar, ports);
	compiledByGrammar.set(grammar, compiled);
	return { ok: true, value: compiled };
}
