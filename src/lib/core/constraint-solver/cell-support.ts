import { addBit, createBits } from './bit-set';

type Selector = Readonly<{ direction: string; portId?: string }>;
type RuleEndpoint = Required<Selector> & Readonly<{ archetypeIndex: number }>;
type Rule = Readonly<{ from: RuleEndpoint; to: RuleEndpoint }>;

/** Sparse support rows indexed by source archetype; absent rows allow no target archetype. */
export type CellSupport = ReadonlyMap<number, Uint32Array>;
type MutableSupport = Map<number, Uint32Array>;
type Supports = { forward: MutableSupport; reverse: MutableSupport };

const emptySupport: CellSupport = new Map();
const unsupported: Readonly<{ forward: CellSupport; reverse: CellSupport }> = {
	forward: emptySupport,
	reverse: emptySupport
};

function supportKey(from: Selector, to: Selector) {
	return JSON.stringify([from.direction, from.portId, to.direction, to.portId]);
}

function selectors({ direction, portId }: RuleEndpoint): Selector[] {
	return [{ direction }, { direction, portId }];
}

function addSupport(table: MutableSupport, row: number, column: number, archetypeCount: number) {
	let bits = table.get(row);
	if (!bits) {
		bits = createBits(archetypeCount);
		table.set(row, bits);
	}
	addBit(bits, column);
}

export function createCellSupports(archetypeCount: number, rules: readonly Rule[]) {
	const supportsBySelectors = new Map<string, Supports>();
	for (const { from, to } of rules) {
		for (const source of selectors(from)) {
			for (const target of selectors(to)) {
				const key = supportKey(source, target);
				let support = supportsBySelectors.get(key);
				if (!support) {
					support = { forward: new Map(), reverse: new Map() };
					supportsBySelectors.set(key, support);
				}
				addSupport(support.forward, from.archetypeIndex, to.archetypeIndex, archetypeCount);
				addSupport(support.reverse, to.archetypeIndex, from.archetypeIndex, archetypeCount);
			}
		}
	}
	return (from: Selector, to: Selector) =>
		supportsBySelectors.get(supportKey(from, to)) ?? unsupported;
}
