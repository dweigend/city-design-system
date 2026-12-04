import type { AddressCell, AddressSpace, CellRef } from '../../../lib/domain/address-space';
import type { Site } from './study-site';

const bySpace = new WeakMap<AddressSpace, ReadonlyMap<CellRef, readonly CellRef[]>>();

/** Indexes the cap units immediately under a marked tree foot by the unit that stands on it. */
export function readFoundationCaps({
	lattice,
	space
}: Site): ReadonlyMap<CellRef, readonly CellRef[]> {
	const cached = bySpace.get(space);
	if (cached) return cached;
	const byFoot = new Map(
		lattice.nodes.flatMap(({ id, foundationFoot }) =>
			foundationFoot ? [[id, [] as AddressCell[]] as const] : []
		)
	);
	if (byFoot.size)
		for (const cell of space.cells)
			for (const joint of cell.groundJoints) byFoot.get(joint)?.push(cell);
	const caps = new Map<CellRef, CellRef[]>();
	for (const cells of byFoot.values()) {
		const levels = Map.groupBy(cells, ({ level }) => level);
		for (const { id, level } of cells) {
			const below = levels.get(level - 1);
			if (below) caps.set(id, [...(caps.get(id) ?? []), ...below.map((cell) => cell.id)]);
		}
	}
	bySpace.set(space, caps);
	return caps;
}
