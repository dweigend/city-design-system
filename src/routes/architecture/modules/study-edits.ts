import type { AddressSpace } from '../../../lib/domain/address-space';
import type { Occupancy } from '../../../lib/domain/module-body';
import type { OccupancyEdits } from '../../../lib/world/architecture-graph';

/** Records only the changed visible cells, retaining edits outside the current height. */
export function recordStudyEdits(
	edits: OccupancyEdits,
	before: Occupancy,
	after: Occupancy,
	space?: AddressSpace
): OccupancyEdits {
	if (before === after) return edits;
	const next = new Map(edits);
	const editable = (cell: string) => !space?.cell(cell)?.depth;
	for (const cell of before.keys()) if (editable(cell) && !after.has(cell)) next.set(cell, null);
	for (const [cell, owner] of after)
		if (editable(cell) && before.get(cell) !== owner) next.set(cell, owner);
	return next;
}
