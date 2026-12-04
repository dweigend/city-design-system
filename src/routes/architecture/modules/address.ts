import { crossProduct, scaled, sum, unitVector, type Vec3 } from '../../../lib/core/geometry';
import type { CityLattice } from '../../../lib/domain/city-volume';

/** An addressed cell: the ID of a lattice bay. */
export type CellRef = string;

/** One planar face of a cell boundary, wound outward, with the cell across it or null. `id` is
 * the face key both cells share. */
export type FacePatch = Readonly<{
	id: string;
	loop: readonly Vec3[];
	normal: Vec3;
	across: CellRef | null;
}>;

/** Addressed space cells and their boundaries, the same for every plan grid and lattice. */
export type AddressSpace = Readonly<{
	cells: readonly CellRef[];
	boundary(cell: CellRef): readonly FacePatch[];
	/** Zero-based storey of a cell. */
	levelOf(cell: CellRef): number;
	/** Plan cell under a cell. */
	planOf(cell: CellRef): string;
	/** Lattice joint IDs of a cell, for loads on the frame. */
	jointsOf(cell: CellRef): readonly string[];
}>;

/** Newell normal of a loop, unit length. */
export function readLoopNormal(loop: readonly Vec3[]): Vec3 {
	const twice = loop.reduce<Vec3>(
		(total, point, i) => sum(total, crossProduct(point, loop[(i + 1) % loop.length])),
		[0, 0, 0]
	);
	return unitVector(twice);
}

/** Vertex mean of a loop in meters. */
export function readLoopCentre(loop: readonly Vec3[]): Vec3 {
	return scaled(
		loop.reduce<Vec3>((total, point) => sum(total, point), [0, 0, 0]),
		1 / loop.length
	);
}

const faceKey = (face: readonly string[]) => JSON.stringify([...new Set(face)].sort());

/** The bays owning each face key, once per solid. */
function faceOwners(lattice: CityLattice) {
	const owners = new Map<string, string[]>();
	for (const { bay, faces } of lattice.solids)
		for (const face of faces)
			owners.set(faceKey(face), [...(owners.get(faceKey(face)) ?? []), bay]);
	return owners;
}

function readBoundaries(lattice: CityLattice) {
	const joints = new Map(lattice.nodes.map(({ id, position }) => [id, position]));
	const owners = faceOwners(lattice);
	const boundaries = new Map<CellRef, FacePatch[]>();
	const cellJoints = new Map<CellRef, Set<string>>();
	for (const { bay, faces } of lattice.solids)
		for (const face of faces) {
			const id = faceKey(face);
			const all = owners.get(id) ?? [];
			const others = all.filter((owner) => owner !== bay);
			cellJoints.set(bay, new Set([...(cellJoints.get(bay) ?? []), ...face]));
			if (all.length > others.length + 1) continue;
			const loop = face.map((joint) => joints.get(joint) as Vec3);
			const patch = { id, loop, normal: readLoopNormal(loop), across: others[0] ?? null };
			boundaries.set(bay, [...(boundaries.get(bay) ?? []), patch]);
		}
	return { boundaries, cellJoints };
}

/** The faces of the lattice solids, grouped by bay. A face shared by solids of two bays is a
 * patch of both, with the other bay across; a face between solids of one bay is inside the
 * cell and left out. Faces are keyed by their sorted joint IDs. */
export function createAddressSpace(lattice: CityLattice): AddressSpace {
	const { boundaries, cellJoints } = readBoundaries(lattice);
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	const cells = lattice.cells.map(({ id }) => id).filter((id) => boundaries.has(id));
	return {
		cells,
		boundary: (cell) => boundaries.get(cell) ?? [],
		levelOf: (cell) => bays.get(cell)?.level ?? -1,
		planOf: (cell) => bays.get(cell)?.planCellId ?? '',
		jointsOf: (cell) => [...(cellJoints.get(cell) ?? [])].sort()
	};
}

/** The distinct cells across the faces of a cell, in face order. */
export function readNeighbours(space: AddressSpace, cell: CellRef): readonly CellRef[] {
	return [
		...new Set(space.boundary(cell).flatMap(({ across }) => (across === null ? [] : [across])))
	];
}
