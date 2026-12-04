import { readNeighbors, type CellRef } from '../address-space';
import { readFoundationCaps } from './foundation';
import type { ModuleSite } from './site';

/** Which module reserves each occupied cell. Several cells may name one module ID: a module ID
 * is one body (GRID-7, FORM-12). */
export type Occupancy = ReadonlyMap<CellRef, string>;

/** The cells of every module, modules in ID order, cells in address order. */
export function readModuleCells(site: ModuleSite, occupancy: Occupancy) {
	const modules = new Map<string, CellRef[]>();
	for (const { id: cell } of site.space.cells) {
		const id = occupancy.get(cell);
		if (id !== undefined) modules.set(id, [...(modules.get(id) ?? []), cell]);
	}
	return new Map([...modules].sort(([a], [b]) => compareIds(a, b)));
}

function readIdNumber(id: string) {
	if (!/^m[1-9]\d*$/.test(id)) return undefined;
	const value = Number(id.slice(1));
	return Number.isSafeInteger(value) ? value : undefined;
}

function compareIds(a: string, b: string) {
	const first = readIdNumber(a) ?? Infinity;
	const second = readIdNumber(b) ?? Infinity;
	if (first === second) return a < b ? -1 : +(a > b);
	return first < second ? -1 : 1;
}

function validateCounter(counter: number) {
	if (!Number.isSafeInteger(counter) || counter < 0)
		throw new RangeError('Expected a safe non-negative module counter');
}

/** The first counter value above the generated IDs in the occupancy. */
function readFirstCounter(occupancy: Occupancy) {
	let highest = 0;
	for (const id of occupancy.values()) highest = Math.max(highest, readIdNumber(id) ?? 0);
	return highest + 1;
}

/** Reserves existing IDs and advances the same counter through every allocation in an edit. */
function createModuleIds(occupancy: Occupancy, counter: number) {
	validateCounter(counter);
	const reserved = new Set(occupancy.values());
	let cursor = Math.max(counter, /* Exact arithmetic: generated IDs start at m1. */ 1);
	return {
		take() {
			while (reserved.has(`m${cursor}`)) {
				cursor++;
				validateCounter(cursor);
			}
			const id = `m${cursor}`;
			cursor++;
			validateCounter(cursor);
			return id;
		},
		readCounter: () => cursor
	};
}

/** Whether the building rights let one body cover all these parcels. */
function rightsPermit(site: ModuleSite, parcels: ReadonlySet<string>) {
	if (parcels.size <= 1) return true;
	return site.rights.some((group) => [...parcels].every((parcel) => group.includes(parcel)));
}

/** Whether an empty cell may join a module: it shares a face with the module and the building
 * rights cover the parcels of the module and the cell. */
function canJoin(site: ModuleSite, occupancy: Occupancy, module: string, cell: CellRef) {
	if (occupancy.has(cell)) return false;
	if (!readNeighbors(site.space, cell).some((next) => occupancy.get(next) === module)) return false;
	const parcels = new Set(site.space.cell(cell)?.parcels);
	for (const [other, id] of occupancy)
		if (id === module)
			for (const parcel of site.space.cell(other)?.parcels ?? []) parcels.add(parcel);
	return rightsPermit(site, parcels);
}

/** Adds an empty cell: it joins `into` when allowed, otherwise it starts a new module with the
 * first available ID from the supplied counter. Returns the occupancy, the cell's module
 * and the next counter. Unknown or occupied cells throw. */
function addCell(
	site: ModuleSite,
	occupancy: Occupancy,
	cell: CellRef,
	counter: number,
	into?: string
) {
	validateCounter(counter);
	const address = site.space.cell(cell);
	if (!address) throw new RangeError(`Unknown cell ${cell}`);
	if (occupancy.has(cell)) throw new RangeError(`Occupied cell ${cell}`);
	if (!rightsPermit(site, new Set(address.parcels)))
		throw new RangeError(`Missing building rights for ${cell}`);
	if (into !== undefined && canJoin(site, occupancy, into, cell))
		return { occupancy: new Map(occupancy).set(cell, into) as Occupancy, module: into, counter };
	const ids = createModuleIds(occupancy, counter);
	const module = ids.take();
	return {
		occupancy: new Map(occupancy).set(cell, module) as Occupancy,
		module,
		counter: ids.readCounter()
	};
}

/** Removes a cell. A module split into several face-connected parts keeps its ID on the part
 * holding its first cell; every other part takes the next counter ID. */
function removeCell(site: ModuleSite, occupancy: Occupancy, cell: CellRef, counter: number) {
	validateCounter(counter);
	const module = occupancy.get(cell);
	if (module === undefined) return { occupancy, counter };
	const remaining = new Map(occupancy);
	remaining.delete(cell);
	const rest = site.space.cells.flatMap(({ id }) => (remaining.get(id) === module ? [id] : []));
	return relabelComponents(site, remaining, [[module, rest]], createModuleIds(occupancy, counter));
}

/** Applies a preset fill, discarding cells without rights and splitting disconnected bodies.
 * Groups within each planned body are allocated in fill order, then split in address order. */
function applyOccupancy(site: ModuleSite, planned: Occupancy, counter?: number) {
	if (counter !== undefined) validateCounter(counter);
	const permitted = new Map<CellRef, string>();
	const first = readFirstCounter(planned);
	const ids = createModuleIds(planned, Math.max(counter ?? first, first));
	for (const [module, fills] of Map.groupBy(planned, ([, id]) => id)) {
		const groups = [{ id: module, parcels: new Set<string>() }];
		for (const [cell] of fills) {
			const address = site.space.cell(cell);
			if (!address) throw new RangeError(`Unknown cell ${cell}`);
			const parcels = new Set(address.parcels);
			if (!rightsPermit(site, parcels)) continue;
			let group = groups.find((candidate) =>
				rightsPermit(site, new Set([...candidate.parcels, ...parcels]))
			);
			if (!group) {
				group = { id: ids.take(), parcels: new Set<string>() };
				groups.push(group);
			}
			for (const parcel of parcels) group.parcels.add(parcel);
			permitted.set(cell, group.id);
		}
	}
	return relabelComponents(site, permitted, readModuleCells(site, permitted), ids);
}

/** Applies presets and edits to module occupancy, with an explicit ID counter. */
export const moduleOccupancy = Object.freeze({ applyOccupancy, addCell, removeCell });

function relabelComponents(
	site: ModuleSite,
	occupancy: Occupancy,
	modules: Iterable<readonly [string, readonly CellRef[]]>,
	ids: ReturnType<typeof createModuleIds>
) {
	const updated = new Map(occupancy);
	for (const [module, cells] of modules) {
		const seen = new Set<CellRef>();
		for (const [index, start] of cells.entries()) {
			if (seen.has(start)) continue;
			const id = index === 0 ? module : ids.take();
			for (const part of readPart(site, occupancy, module, start, seen)) updated.set(part, id);
		}
	}
	return { occupancy: updated as Occupancy, counter: ids.readCounter() };
}

/** The face-connected cells of one module reached from a start cell, marked as seen. */
function readPart(
	site: ModuleSite,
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
export function readGrowthCells(site: ModuleSite, occupancy: Occupancy): readonly CellRef[] {
	const { space } = site;
	const permitted = space.cells.filter(({ parcels }) => rightsPermit(site, new Set(parcels)));
	const capsByFoot = readFoundationCaps(site);
	if (!occupancy.size)
		return permitted.flatMap(({ id, groundJoints }) =>
			groundJoints.length > 0 && !capsByFoot.has(id) ? [id] : []
		);
	const offered = new Set([...occupancy.keys()].flatMap((cell) => readNeighbors(space, cell)));
	for (const [upper, caps] of capsByFoot)
		if (caps.some((cap) => occupancy.has(cap))) offered.add(upper);
	return permitted.flatMap(({ id }) => (offered.has(id) && !occupancy.has(id) ? [id] : []));
}
