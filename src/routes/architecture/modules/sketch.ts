import type { CellSpace, FineCell } from '../../../lib/domain/cell-space';
import { bayKey, fitOccupancy, type ModuleGrid } from './study';

/** The sketch as storeys per line position: left stack, empty gangway bay, middle stack, run.
 * The left stack shares one storey with the middle stack, so exactly one gangway derives; its
 * top module stands above the frame on the module below. */
const sketchLine: readonly (readonly number[])[] = [
	/* Exact arithmetic: left column, its top above a three-storey frame. */ [2, 3],
	/* Exact arithmetic: the empty bay the gangway spans. */ [],
	/* Exact arithmetic: middle column from the ground to the frame top. */ [0, 1, 2],
	/* Exact arithmetic: the horizontal run on the first upper storey. */ [1],
	[1]
];

/** Cells crossed from a start cell leaving through one side, then always through the side
 * opposite the entry. Stops at the parcel edge, an odd-sided cell or a repeated cell. */
function walkLine(cells: ReadonlyMap<string, FineCell>, start: FineCell, side: number) {
	const line = [start.id];
	let cell = start;
	let exit = side;
	while (cell.sides.length % 2 === 0) {
		const next = cell.sides[exit]?.neighbour;
		const after = next ? cells.get(next) : undefined;
		if (!after || line.includes(after.id)) break;
		const from = cell.id;
		const entry = after.sides.findIndex(({ neighbour }) => neighbour === from);
		line.push(after.id);
		exit = (entry + after.sides.length / 2) % after.sides.length;
		cell = after;
	}
	return line;
}

/** Bays along one straight line of cells: the first line in cell and side order that is long
 * enough for the sketch, else the longest. Works on any quad grid (FORM-9). */
export function readCellLine(space: CellSpace): readonly string[] {
	const cells = new Map(space.cells.map((cell) => [cell.id, cell]));
	let best: readonly string[] = [];
	for (const start of space.cells)
		for (const side of start.sides.keys()) {
			const line = walkLine(cells, start, side);
			if (line.length >= sketchLine.length) return line;
			if (line.length > best.length) best = line;
		}
	return best;
}

/** The fixed starting state of the sketch: two module columns, one gangway, one horizontal run. */
export function readSketchOccupancy(grid: ModuleGrid): ReadonlySet<string> {
	const line = readCellLine(grid.space);
	const keys = sketchLine.flatMap((storeys, i) =>
		line[i] ? storeys.map((storey) => bayKey({ cellId: line[i], storey })) : []
	);
	return fitOccupancy(grid, keys);
}
