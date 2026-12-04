import { createStripSpace, type Parcel } from '../../../lib/domain/cell-space';
import { defaults, interpretations } from '../../../config/module-study';
import { readGeometricSides, readOppositeSide } from './sides';

/** One storey of one bay, addressed by fine cell and zero-based storey. */
export type Bay = Readonly<{ cellId: string; storey: number }>;

/** Stable key of a bay: JSON `[cell ID, storey]`. */
export const bayKey = ({ cellId, storey }: Bay) => JSON.stringify([cellId, storey]);

export function readBay(key: string): Bay {
	const [cellId, storey] = JSON.parse(key) as [string, number];
	return { cellId, storey };
}

/** The parcel's cell space, sized to the frame plus the module stack allowed above it. */
export function createModuleGrid(parcel: Parcel, frameStoreys: number) {
	const space = createStripSpace({
		...parcel,
		storeyCount: frameStoreys + defaults.stackAboveFrameStoreys
	});
	const cells = new Map(space.cells.map((cell) => [cell.id, cell]));
	return { space, cells, frameStoreys };
}

/** A cell space with its frame height. */
export type ModuleGrid = ReturnType<typeof createModuleGrid>;

function storeyCount(grid: ModuleGrid) {
	return grid.space.storeyCount;
}

/** Same-storey neighbours across each side of a bay, `null` at the parcel edge. */
function sideNeighbours(grid: ModuleGrid, { cellId, storey }: Bay) {
	const cell = grid.cells.get(cellId);
	return (cell?.sides ?? []).map(({ neighbour }) =>
		neighbour === null ? null : { cellId: neighbour, storey }
	);
}

/** Support (interpretation `support`): inside the frame the beams carry a bay; above the frame
 * top only a module directly below carries it. */
export function isSupported(grid: ModuleGrid, occupied: ReadonlySet<string>, bay: Bay) {
	if (bay.storey < grid.frameStoreys) return true;
	return occupied.has(bayKey({ cellId: bay.cellId, storey: bay.storey - 1 }));
}

/** Keeps only bays that exist in this grid, in the given order. */
export function fitOccupancy(grid: ModuleGrid, keys: Iterable<string>): ReadonlySet<string> {
	return new Set(
		[...keys].filter((key) => {
			const { cellId, storey } = readBay(key);
			return grid.cells.has(cellId) && storey >= 0 && storey < storeyCount(grid);
		})
	);
}

/** Empty, supported bays next to a module on its storey or directly above it. With no module,
 * every ground bay. Sorted by key. */
export function readGrowthBays(grid: ModuleGrid, occupied: ReadonlySet<string>): readonly Bay[] {
	const found = new Map<string, Bay>();
	const offer = (bay: Bay) => {
		const key = bayKey(bay);
		if (bay.storey >= storeyCount(grid) || occupied.has(key)) return;
		if (isSupported(grid, occupied, bay)) found.set(key, bay);
	};
	if (!occupied.size) for (const { id } of grid.space.cells) offer({ cellId: id, storey: 0 });
	for (const key of occupied) {
		const bay = readBay(key);
		offer({ cellId: bay.cellId, storey: bay.storey + 1 });
		for (const next of sideNeighbours(grid, bay)) if (next) offer(next);
	}
	return [...found.entries()].sort(([a], [b]) => (a < b ? -1 : Number(a > b))).map(([, b]) => b);
}

/** Adds a module to an empty supported bay or removes it from an occupied one. Removal never
 * cascades: modules left without support are reported by `readModules`. */
export function toggleModule(grid: ModuleGrid, occupied: ReadonlySet<string>, bay: Bay) {
	const { cellId, storey } = bay;
	if (!grid.cells.has(cellId) || !Number.isInteger(storey) || storey < 0)
		throw new RangeError(`Unknown study bay ${bayKey(bay)}`);
	if (storey >= storeyCount(grid)) throw new RangeError(`Study bay above the grid ${bayKey(bay)}`);
	const key = bayKey(bay);
	const next = new Set(occupied);
	if (next.has(key)) next.delete(key);
	else if (isSupported(grid, occupied, bay)) next.add(key);
	return next as ReadonlySet<string>;
}

/** Places bays from the bottom up, keeping each only when the support rule carries it at that
 * moment. Bays outside the grid are skipped. */
export function placeBottomUp(grid: ModuleGrid, bays: Iterable<Bay>): ReadonlySet<string> {
	const fitting = [...bays].filter(
		({ cellId, storey }) =>
			grid.cells.has(cellId) &&
			Number.isInteger(storey) &&
			storey >= 0 &&
			storey < storeyCount(grid)
	);
	let occupied: ReadonlySet<string> = new Set();
	for (const bay of fitting.toSorted((a, b) => a.storey - b.storey))
		if (!occupied.has(bayKey(bay)) && isSupported(grid, occupied, bay))
			occupied = toggleModule(grid, occupied, bay);
	return occupied;
}

/** Occupied bays in key order with their support state. */
export function readModules(grid: ModuleGrid, occupied: ReadonlySet<string>) {
	return [...occupied].sort().map((key) => {
		const bay = readBay(key);
		return { ...bay, key, supported: isSupported(grid, occupied, bay) };
	});
}

/** A joint derived from occupancy (FORM-5). */
export type Connector =
	| Readonly<{ kind: 'collar'; cellId: string; side: number; storey: number }>
	| Readonly<{ kind: 'stack-collar'; cellId: string; storey: number }>
	| Readonly<{
			kind: 'gangway';
			cellId: string;
			/** Geometric side indices, see `readGeometricSides`. */
			sides: readonly [number, number];
			storey: number;
	  }>
	| Readonly<{ kind: 'slab'; cellId: string; storey: number }>;

/** Derives every connector from the occupancy, never by hand: a collar where two modules touch
 * across a side, a stack collar between stacked modules, a gangway over an empty bay between
 * modules on opposite sides, and a slab under each module of a run. Ordered by kind, then key. */
export function readConnectors(grid: ModuleGrid, occupied: ReadonlySet<string>) {
	const has = (bay: Bay | null) => bay !== null && occupied.has(bayKey(bay));
	const modules = [...occupied].sort().map((key) => moduleConnectors(grid, readBay(key), has));
	const pick = (kind: Connector['kind']) =>
		modules.flatMap((found) => found.filter((connector) => connector.kind === kind));
	return [
		...pick('collar'),
		...pick('stack-collar'),
		...pick('slab'),
		...readGangways(grid, has)
	] as readonly Connector[];
}

type Occupied = (bay: Bay | null) => boolean;

function moduleConnectors(grid: ModuleGrid, bay: Bay, has: Occupied): Connector[] {
	const found: Connector[] = [];
	const neighbours = sideNeighbours(grid, bay);
	for (const [side, next] of neighbours.entries())
		if (next && has(next) && bay.cellId < next.cellId)
			found.push({ kind: 'collar', cellId: bay.cellId, side, storey: bay.storey });
	if (has({ cellId: bay.cellId, storey: bay.storey + 1 }))
		found.push({ kind: 'stack-collar', ...bay });
	if (interpretations.slab === 'every-module' || neighbours.some(has))
		found.push({ kind: 'slab', ...bay });
	return found;
}

function readGangways(grid: ModuleGrid, has: Occupied): Connector[] {
	return grid.space.cells.flatMap((cell) =>
		Array.from({ length: storeyCount(grid) }, (_, storey): Connector[] => {
			const bay = { cellId: cell.id, storey };
			const sides = has(bay) ? undefined : oppositeOccupied(grid, bay, has);
			return sides ? [{ kind: 'gangway', ...bay, sides }] : [];
		}).flat()
	);
}

/** The first pair of opposite geometric sides with a module across each, by the one opposite
 * rule of `readOppositeSide`. Indices refer to `readGeometricSides(cell)`. */
function oppositeOccupied(grid: ModuleGrid, bay: Bay, has: Occupied) {
	const cell = grid.cells.get(bay.cellId);
	if (!cell) return undefined;
	const sides = readGeometricSides(cell);
	const across = (side: number) =>
		sides[side].segments.some((segment) => {
			const neighbour = cell.sides[segment].neighbour;
			return neighbour !== null && has({ cellId: neighbour, storey: bay.storey });
		});
	for (const side of sides.keys()) {
		const opposite = readOppositeSide(sides, side);
		if (opposite !== undefined && across(side) && across(opposite))
			return [side, opposite] as const;
	}
	return undefined;
}
