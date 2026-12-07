import type { Vec2 } from '../../core/geometry';
import type { CellRef } from '../../domain/address-space';
import type { ArchitectureSite } from './site';

/** An oriented outside edge of a site in world XY meters, with its terrain elevations. */
export type SiteEdge = Readonly<{ from: Vec2; to: Vec2; baseZ: number }>;

/** The addressed cells and outside edges of a selection in one block.
 * Every cell is covered by the selected columns. Shared cells needing another column stay
 * outside the selection. Results follow block order and are detached from the block arrays. */
export function readBlockSite(
	block: ArchitectureSite,
	planCellIds: readonly string[]
): Readonly<{ cells: readonly CellRef[]; edges: readonly SiteEdge[] }> {
	const selection = new Set(planCellIds);
	const columns = block.columns.filter(({ planCellId }) => selection.has(planCellId));
	if (!columns.length || columns.length !== selection.size || selection.size !== planCellIds.length)
		throw new RangeError('A block site needs distinct existing plan cells');

	const cells = block.space.cells
		.filter(({ planCells }) => planCells.every((planCellId) => selection.has(planCellId)))
		.map(({ id }) => id);
	const edges = columns.flatMap(({ neighbors, corners }) =>
		corners.flatMap(({ position: [east, north, groundZ] }, side): SiteEdge[] => {
			const neighbor = neighbors[side];
			if (neighbor !== null && selection.has(neighbor)) return [];
			const [nextEast, nextNorth, nextGroundZ] = corners[(side + 1) % corners.length].position;
			return [
				{ from: [east, north], to: [nextEast, nextNorth], baseZ: Math.min(groundZ, nextGroundZ) }
			];
		})
	);
	return { cells, edges };
}
