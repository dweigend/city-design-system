import { readVertexMean } from '../../core/geometry';
import { readBayCells, type CellRef } from '../../domain/address-space';
import type { ArchitectureSite } from '../architecture-site';

/** Resolves the vertical axis of an explicit column or the first nearest central column. */
export function readAxisColumn({ columns }: ArchitectureSite, planCellId?: string) {
	if (planCellId !== undefined) return columns.find((column) => column.planCellId === planCellId);
	const center = readVertexMean(
		columns.flatMap(({ corners }) => corners.map(({ position }) => position))
	);
	let core = columns[0];
	let nearest = Infinity;
	for (const column of columns) {
		const [x, y] = readVertexMean(column.corners.map(({ position }) => position));
		const distance = Math.hypot(x - center[0], y - center[1]);
		if (distance >= nearest) continue;
		core = column;
		nearest = distance;
	}
	return core;
}

/** Reads the existing bays on a column's vertical axis, from the first level to the last. */
export function readAxisCells(
	site: ArchitectureSite,
	planCellId: string,
	from: number,
	to: number
): CellRef[] | undefined {
	const cells: CellRef[] = [];
	for (let level = from; level < to; level++) {
		const bay = readBayCells(site.space, `${planCellId}/level/${level}`);
		if (!bay.length) return;
		for (const { id } of bay) cells.push(id);
	}
	return cells;
}
