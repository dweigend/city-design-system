import type { CellSpace, FineCell } from '../../../lib/domain/cell-space';
import { sketchPreset } from '../../../config/module-study';
import { readGeometricSides, readOppositeSide, readSideNeighbour, readSideToward } from './sides';
import { placeBottomUp, type ModuleGrid } from './study';

/** Cells crossed from a start cell leaving through one geometric side, then always through the
 * side opposite the entry (`readOppositeSide`). Stops at the parcel edge, a side shared with
 * several cells, a cell without an opposite side or a repeated cell. */
function walkLine(cells: ReadonlyMap<string, FineCell>, start: FineCell, side: number) {
	const line = [start.id];
	let cell = start;
	let exit: number | undefined = side;
	while (exit !== undefined) {
		const next = readSideNeighbour(cell, readGeometricSides(cell)[exit]);
		const after = next ? cells.get(next) : undefined;
		if (!after || line.includes(after.id)) break;
		const sides = readGeometricSides(after);
		const entry = readSideToward(sides, after, cell.id);
		line.push(after.id);
		exit = entry === undefined ? undefined : readOppositeSide(sides, entry);
		cell = after;
	}
	return line;
}

/** Bays along one straight line of cells: the first line in cell and side order that is long
 * enough for the sketch, else the longest. Works on any convex cell grid (FORM-9). */
export function readCellLine(space: CellSpace): readonly string[] {
	const cells = new Map(space.cells.map((cell) => [cell.id, cell]));
	let best: readonly string[] = [];
	for (const start of space.cells)
		for (const side of readGeometricSides(start).keys()) {
			const line = walkLine(cells, start, side);
			if (line.length >= sketchPreset.length) return line;
			if (line.length > best.length) best = line;
		}
	return best;
}

/** The starting state of the sketch preset along the cell line, placed from the bottom up so
 * every module is supported at any frame height. */
export function readSketchOccupancy(grid: ModuleGrid): ReadonlySet<string> {
	const line = readCellLine(grid.space);
	const bays = sketchPreset.flatMap((storeys, i) =>
		line[i] ? storeys.map((storey) => ({ cellId: line[i], storey })) : []
	);
	return placeBottomUp(grid, bays);
}
