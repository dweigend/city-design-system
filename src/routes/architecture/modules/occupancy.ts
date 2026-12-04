import { readNeighbours, type CellRef } from './address';
import type { Site } from './site';

/** Which module reserves each occupied cell. Several cells may name one module ID: a module ID
 * is one body (GRID-7, FORM-12). */
export type Occupancy = ReadonlyMap<CellRef, string>;

/** The cells of every module, modules in ID order, cells in address order. */
export function readModuleCells(site: Site, occupancy: Occupancy) {
	const modules = new Map<string, CellRef[]>();
	for (const cell of site.space.cells) {
		const id = occupancy.get(cell);
		if (id !== undefined) modules.set(id, [...(modules.get(id) ?? []), cell]);
	}
	return new Map([...modules].sort(([a], [b]) => compareIds(a, b)));
}

const idNumber = (id: string) => Number(id.slice(1));
const compareIds = (a: string, b: string) => idNumber(a) - idNumber(b) || (a < b ? -1 : +(a > b));

/** The next free module ID, `m` and a counter. */
function nextModuleId(occupancy: Occupancy) {
	return `m${Math.max(0, ...[...occupancy.values()].map(idNumber)) + 1}`;
}

/** Whether the building rights let one body cover all these parcels. */
export function rightsPermit(site: Site, parcels: ReadonlySet<string>) {
	if (parcels.size < 2) return true;
	return site.rights.some((group) => [...parcels].every((parcel) => group.includes(parcel)));
}

/** Whether an empty cell may join a module: it shares a face with the module and the building
 * rights cover the parcels of the module and the cell. */
export function canJoin(site: Site, occupancy: Occupancy, module: string, cell: CellRef) {
	if (occupancy.has(cell)) return false;
	if (!readNeighbours(site.space, cell).some((next) => occupancy.get(next) === module))
		return false;
	const parcels = new Set([site.parcelOf(cell)]);
	for (const [other, id] of occupancy) if (id === module) parcels.add(site.parcelOf(other));
	return rightsPermit(site, parcels);
}

/** Adds an empty cell: it joins `into` when allowed, otherwise it starts a new module. Returns
 * the occupancy and the module the cell now belongs to. Unknown or occupied cells throw. */
export function addCell(site: Site, occupancy: Occupancy, cell: CellRef, into?: string) {
	if (!site.space.cells.includes(cell)) throw new RangeError(`Unknown study cell ${cell}`);
	if (occupancy.has(cell)) throw new RangeError(`Occupied study cell ${cell}`);
	const module =
		into !== undefined && canJoin(site, occupancy, into, cell) ? into : nextModuleId(occupancy);
	return { occupancy: new Map(occupancy).set(cell, module) as Occupancy, module };
}

/** Removes a cell. A module split into several face-connected parts keeps its ID on the part
 * holding its first cell; every other part takes a new ID. */
export function removeCell(site: Site, occupancy: Occupancy, cell: CellRef): Occupancy {
	const module = occupancy.get(cell);
	if (module === undefined) return occupancy;
	const next = new Map(occupancy);
	next.delete(cell);
	const rest = site.space.cells.filter((other) => next.get(other) === module);
	const seen = new Set<CellRef>();
	for (const [index, start] of rest.entries()) {
		if (seen.has(start)) continue;
		const id = index === 0 ? module : nextModuleId(next);
		const queue = [start];
		seen.add(start);
		for (const current of queue) {
			next.set(current, id);
			for (const neighbour of readNeighbours(site.space, current))
				if (next.get(neighbour) === module && !seen.has(neighbour)) {
					seen.add(neighbour);
					queue.push(neighbour);
				}
		}
	}
	return next;
}

/** Empty cells offered for a module: every cell across a face of a module, or every ground cell
 * when nothing is built (interpretation `growth`). In address order. */
export function readGrowthCells(site: Site, occupancy: Occupancy): readonly CellRef[] {
	const { space } = site;
	if (!occupancy.size) return space.cells.filter((cell) => space.levelOf(cell) === 0);
	const offered = new Set([...occupancy.keys()].flatMap((cell) => readNeighbours(space, cell)));
	return space.cells.filter((cell) => offered.has(cell) && !occupancy.has(cell));
}
