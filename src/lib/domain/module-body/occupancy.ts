import { readClusters, readNeighbors, type CellRef } from '../address-space';
import { readFoundationCaps } from './foundation';
import type { ModuleSite } from './site';

/** Which module reserves each occupied cell. Several cells may name one module ID: a module ID
 * is one body (GRID-7, FORM-12). */
export type Occupancy = ReadonlyMap<CellRef, string>;

/** An address that stays occupied but changes module ID. */
export type OccupancyMove = Readonly<{ cell: CellRef; from: string; to: string }>;

const noMoves: readonly OccupancyMove[] = Object.freeze([]);

/** Reassignments from input to final occupancy, in UTF-16 cell order. */
function readMoves(before: Occupancy, after: Occupancy): readonly OccupancyMove[] {
	const moves: OccupancyMove[] = [];
	for (const [cell, from] of before) {
		const to = after.get(cell);
		if (to !== undefined && to !== from) moves.push({ cell, from, to });
	}
	return moves.sort((a, b) => (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0));
}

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

/** Whether the addressed cells can share one body under the site's building rights. */
function hasBuildingRights(site: Pick<ModuleSite, 'space' | 'rights'>, cells: Iterable<CellRef>) {
	const parcels = new Set<string>();
	for (const id of cells) {
		const cell = site.space.cell(id);
		if (!cell) return false;
		for (const parcel of cell.parcels) parcels.add(parcel);
	}
	return rightsPermit(site, parcels);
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
 * and the next counter, with no moves for an add. Unknown or occupied cells throw. */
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
		return {
			occupancy: new Map(occupancy).set(cell, into) as Occupancy,
			module: into,
			counter,
			moves: noMoves
		};
	const ids = createModuleIds(occupancy, counter);
	const module = ids.take();
	return {
		occupancy: new Map(occupancy).set(cell, module) as Occupancy,
		module,
		counter: ids.readCounter(),
		moves: noMoves
	};
}

/** Removes a cell. A module split into several face-connected parts keeps its ID on the part
 * holding its first cell; every other part takes the next counter ID. */
function removeCell(site: ModuleSite, occupancy: Occupancy, cell: CellRef, counter: number) {
	validateCounter(counter);
	const module = occupancy.get(cell);
	if (module === undefined) return { occupancy, counter, moves: noMoves };
	const remaining = new Map(occupancy);
	remaining.delete(cell);
	const rest = site.space.cells.flatMap(({ id }) => (remaining.get(id) === module ? [id] : []));
	const result = relabelComponents(
		site,
		remaining,
		[[module, rest]],
		createModuleIds(occupancy, counter)
	);
	return { ...result, moves: readMoves(occupancy, result.occupancy) };
}

/** Applies a preset fill, discarding cells without rights and splitting disconnected bodies.
 * Groups within each planned body are allocated in fill order, then split in address order.
 * When supplied, previous occupancy is the move baseline and its IDs bound new allocations.
 * The counter carries forward IDs retired before the previous occupancy. */
function applyOccupancy(
	site: ModuleSite,
	planned: Occupancy,
	counter?: number,
	previous?: Occupancy
) {
	if (counter !== undefined) validateCounter(counter);
	const permitted = new Map<CellRef, string>();
	const first = Math.max(readFirstCounter(planned), previous ? readFirstCounter(previous) : 0);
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
	const result = relabelComponents(site, permitted, readModuleCells(site, permitted), ids);
	return { ...result, moves: readMoves(previous ?? planned, result.occupancy) };
}

/** Applies presets and edits to module occupancy, with an explicit ID counter. */
export const moduleOccupancy = Object.freeze({
	applyOccupancy,
	addCell,
	removeCell,
	hasBuildingRights
});

function relabelComponents(
	site: ModuleSite,
	occupancy: Occupancy,
	modules: Iterable<readonly [string, readonly CellRef[]]>,
	ids: ReturnType<typeof createModuleIds>
) {
	const updated = new Map(occupancy);
	for (const [module, cells] of modules) {
		const clusters = readClusters(site.space, () => true, cells);
		const byCell = new Map(
			clusters.flatMap((cluster) => cluster.map((id) => [id, cluster] as const))
		);
		for (const [index, start] of cells.entries()) {
			const cluster = byCell.get(start);
			if (!cluster) continue;
			// Identity and counter allocation follow site address order.
			const id = index === 0 ? module : ids.take();
			for (const cell of cluster) {
				updated.set(cell, id);
				byCell.delete(cell);
			}
		}
	}
	return { occupancy: updated as Occupancy, counter: ids.readCounter() };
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
