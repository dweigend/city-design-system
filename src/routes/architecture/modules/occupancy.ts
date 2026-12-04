import { readNeighbors, type CellRef } from '../../../lib/domain/address-space';
import { readFoundationCaps } from './foundation';
import type { Site } from './study-site';

/** Which module reserves each occupied cell. Several cells may name one module ID: a module ID
 * is one body (GRID-7, FORM-12). */
export type Occupancy = ReadonlyMap<CellRef, string>;

/** The cells of every module, modules in ID order, cells in address order. */
export function readModuleCells(site: Site, occupancy: Occupancy) {
	const modules = new Map<string, CellRef[]>();
	for (const { id: cell } of site.space.cells) {
		const id = occupancy.get(cell);
		if (id !== undefined) modules.set(id, [...(modules.get(id) ?? []), cell]);
	}
	return new Map([...modules].sort(([a], [b]) => compareIds(a, b)));
}

const idNumber = (id: string) => Number(id.slice(1));
const compareIds = (a: string, b: string) => idNumber(a) - idNumber(b) || (a < b ? -1 : +(a > b));

/** Module ID of a counter value: `m` and the number. */
const moduleId = (counter: number) => `m${counter}`;

/** The first counter value above every module ID in the occupancy. A study keeps its counter
 * from then on, so a deleted ID is never handed out again. */
export function readFirstCounter(occupancy: Occupancy) {
	return Math.max(0, ...[...occupancy.values()].map(idNumber)) + 1;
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
	if (!readNeighbors(site.space, cell).some((next) => occupancy.get(next) === module)) return false;
	const parcels = new Set(site.space.cell(cell)?.parcels);
	for (const [other, id] of occupancy)
		if (id === module)
			for (const parcel of site.space.cell(other)?.parcels ?? []) parcels.add(parcel);
	return rightsPermit(site, parcels);
}

/** Adds an empty cell: it joins `into` when allowed, otherwise it starts a new module with the
 * ID of `counter`. Returns the occupancy, the module the cell now belongs to and the next
 * counter. Unknown or occupied cells throw. */
export function addCell(
	site: Site,
	occupancy: Occupancy,
	cell: CellRef,
	counter: number,
	into?: string
) {
	const address = site.space.cell(cell);
	if (!address) throw new RangeError(`Unknown study cell ${cell}`);
	if (occupancy.has(cell)) throw new RangeError(`Occupied study cell ${cell}`);
	if (!rightsPermit(site, new Set(address.parcels)))
		throw new RangeError(`Missing building rights for ${cell}`);
	const joins = into !== undefined && canJoin(site, occupancy, into, cell);
	const module = joins ? into : moduleId(counter);
	return {
		occupancy: new Map(occupancy).set(cell, module) as Occupancy,
		module,
		counter: joins ? counter : counter + 1
	};
}

/** Removes a cell. A module split into several face-connected parts keeps its ID on the part
 * holding its first cell; every other part takes the next counter ID. */
export function removeCell(site: Site, occupancy: Occupancy, cell: CellRef, counter: number) {
	const module = occupancy.get(cell);
	if (module === undefined) return { occupancy, counter };
	const remaining = new Map(occupancy);
	remaining.delete(cell);
	const rest = site.space.cells.flatMap(({ id }) => (remaining.get(id) === module ? [id] : []));
	return relabelComponents(site, remaining, [[module, rest]], counter);
}

/** Keeps the original ID on the first component and assigns fresh IDs to the others. */
export function splitDisconnectedModules(site: Site, occupancy: Occupancy, counter: number) {
	return relabelComponents(site, occupancy, readModuleCells(site, occupancy), counter);
}

function relabelComponents(
	site: Site,
	occupancy: Occupancy,
	modules: Iterable<readonly [string, readonly CellRef[]]>,
	counter: number
) {
	let next = counter;
	const updated = new Map(occupancy);
	for (const [module, cells] of modules) {
		const seen = new Set<CellRef>();
		for (const [index, start] of cells.entries()) {
			if (seen.has(start)) continue;
			const id = index === 0 ? module : moduleId(next++);
			for (const part of readPart(site, occupancy, module, start, seen)) updated.set(part, id);
		}
	}
	return { occupancy: updated as Occupancy, counter: next };
}

/** The face-connected cells of one module reached from a start cell, marked as seen. */
function readPart(
	site: Site,
	occupancy: Occupancy,
	module: string,
	start: CellRef,
	seen: Set<CellRef>
) {
	const queue = [start];
	seen.add(start);
	for (const current of queue)
		for (const neighbor of readNeighbors(site.space, current))
			if (occupancy.get(neighbor) === module && !seen.has(neighbor)) {
				seen.add(neighbor);
				queue.push(neighbor);
			}
	return queue;
}

/** Empty face neighbors and units standing on an occupied cap, in address order.
 * An empty site offers ground cells. A point bearing permits a new body without joining one. */
export function readGrowthCells(site: Site, occupancy: Occupancy): readonly CellRef[] {
	const { space } = site;
	const permitted = space.cells.filter(({ parcels }) => rightsPermit(site, new Set(parcels)));
	if (!occupancy.size) return permitted.flatMap(({ id, level }) => (level === 0 ? [id] : []));
	const offered = new Set([...occupancy.keys()].flatMap((cell) => readNeighbors(space, cell)));
	for (const [upper, caps] of readFoundationCaps(site))
		if (caps.some((cap) => occupancy.has(cap))) offered.add(upper);
	return permitted.flatMap(({ id }) => (offered.has(id) && !occupancy.has(id) ? [id] : []));
}
