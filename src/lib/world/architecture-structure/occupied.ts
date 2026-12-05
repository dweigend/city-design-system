import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { AddressCell, CellRef } from '../../domain/address-space';
import { readBayCells } from '../../domain/address-space';
import { readLatticeBay, type CityLattice } from '../../domain/city-volume';
import { defaults } from '../../../config/architecture-structure';
import { pairKey, type StructureSite } from './systems';

/** Lowest lattice joints of a cell: where its module rests on the frame. */
export function floorJoints(
	site: StructureSite['site'],
	positions: ReadonlyMap<string, Vec3>,
	cell: CellRef
) {
	const joints = site.space.cell(cell)?.joints ?? [];
	const low = Math.min(...joints.map((joint) => (positions.get(joint) as Vec3)[2]));
	return joints.filter(
		(joint) => (positions.get(joint) as Vec3)[2] <= low + defaults.levelToleranceM
	);
}

/** Joint positions, ground contacts, edge IDs by endpoint pair and solid faces of a lattice. */
export type LatticeIndex = Readonly<{
	positions: ReadonlyMap<string, Vec3>;
	grounded: ReadonlySet<string>;
	edges: ReadonlyMap<string, string>;
	faces: ReadonlyMap<string, readonly (readonly string[])[]>;
}>;

/** Reads the index of one lattice for a single layout. */
export function readLatticeIndex(lattice: CityLattice): LatticeIndex {
	return {
		positions: new Map(lattice.nodes.map(({ id, position }) => [id, position])),
		grounded: new Set(
			lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
		),
		edges: new Map(lattice.edges.map(({ id, from, to }) => [pairKey(from, to), id])),
		faces: new Map(lattice.solids.map(({ id, faces }) => [id, faces]))
	};
}

const bayPlan = (bay: string) => bay.slice(0, bay.lastIndexOf('/level/'));

/** Occupied cells whose floor joints neither stand on grade nor rest on another occupied cell.
 * Only these need a column of frame bays beneath them (FORM-8). */
export function readFloatingCells(
	site: StructureSite['site'],
	index: LatticeIndex,
	occupancy: StructureSite['occupancy']
) {
	const carried = new Set<string>();
	const floors: [AddressCell, readonly string[]][] = [];
	for (const id of occupancy.keys()) {
		const cell = site.space.cell(id);
		if (!cell) continue;
		const floor = floorJoints(site, index.positions, id);
		floors.push([cell, floor]);
		const low = new Set(floor);
		for (const joint of cell.joints) if (!low.has(joint)) carried.add(joint);
	}
	const grade = site.lattice.datumZ + defaults.levelToleranceM;
	const rests = (joint: string) =>
		carried.has(joint) ||
		index.grounded.has(joint) ||
		required(index.positions.get(joint), 'floor joint')[2] <= grade;
	return floors.flatMap(([cell, floor]) => (floor.every(rests) ? [] : [cell]));
}

/** Lattice edge IDs around the faces of one solid. */
function readSolidEdges(index: LatticeIndex, solid: CellRef) {
	return (index.faces.get(solid) ?? []).flatMap((face) =>
		face.flatMap((a, i) => {
			const edge = index.edges.get(pairKey(a, face[(i + 1) % face.length]));
			return edge ? [edge] : [];
		})
	);
}

/** Lattice edges of every occupied solid, and every member of a fully occupied bay, with the
 * plan column and level that hold them: the frame that hugs the bodies (FORM-8). */
export function readBodyMembers(
	site: StructureSite['site'],
	index: LatticeIndex,
	occupancy: StructureSite['occupancy']
) {
	const members: { id: string; plan: string; level: number }[] = [];
	const occupiedPerBay = new Map<string, number>();
	for (const id of occupancy.keys()) {
		const cell = site.space.cell(id);
		if (!cell) continue;
		const plan = bayPlan(cell.bay);
		for (const edge of readSolidEdges(index, id))
			members.push({ id: edge, plan, level: cell.level });
		occupiedPerBay.set(cell.bay, (occupiedPerBay.get(cell.bay) ?? 0) + 1);
	}
	for (const [bay, count] of occupiedPerBay) {
		const cells = readBayCells(site.space, bay);
		if (cells.length !== count) continue;
		for (const { id } of readLatticeBay(site.lattice, bay).members)
			members.push({ id, plan: bayPlan(bay), level: cells[0].level });
	}
	return members;
}
