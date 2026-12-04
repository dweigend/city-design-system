import type { Occupancy } from '../../../lib/domain/module-body';
import type { OccupancyEdits } from '../../../lib/world/architecture-graph';

/** Records only the changed visible cells, retaining edits outside the current height. */
export function recordStudyEdits(
	edits: OccupancyEdits,
	before: Occupancy,
	after: Occupancy
): OccupancyEdits {
	if (before === after) return edits;
	const next = new Map(edits);
	for (const cell of before.keys()) if (!after.has(cell)) next.set(cell, null);
	for (const [cell, owner] of after) if (before.get(cell) !== owner) next.set(cell, owner);
	return next;
}
