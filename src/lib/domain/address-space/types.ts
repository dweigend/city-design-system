import type { Result } from '../../core/dataflow';
import type { Vec3 } from '../../core/geometry';

/** A stable atomic address, equal to a lattice solid ID. */
export type CellRef = string;

/** Source plan cells and parcels touched by each solid, keyed by atomic address. */
export type SolidProvenance = ReadonlyMap<
	CellRef,
	Readonly<{
		planCells: readonly string[];
		parcels: readonly string[];
	}>
>;

/** One cyclic outward face. A shared patch uses the same triangle diagonal on both sides. */
export type FacePatch = Readonly<{
	id: string;
	vertices: readonly string[];
	loop: readonly Vec3[];
	normal: Vec3;
	across: CellRef | null;
	triangles: readonly (readonly [string, string, string])[];
	dockable: boolean;
}>;

/** The smallest occupiable cell, with its bay, source columns and marked terrain contacts or foundation feet. */
export type AddressCell = Readonly<{
	id: CellRef;
	bay: string;
	planCells: readonly string[];
	parcels: readonly string[];
	level: number;
	groundJoints: readonly string[];
	joints: readonly string[];
	faces: readonly FacePatch[];
}>;

/** Atomic cells in lattice solid order, with address and bay lookups. */
export type AddressSpace = Readonly<{
	cells: readonly AddressCell[];
	cell(id: CellRef): AddressCell | undefined;
	boundary(id: CellRef): readonly FacePatch[];
	bayCells(bay: string): readonly AddressCell[];
}>;

/** Address space or the reason the lattice or its provenance cannot be addressed. */
export type AddressSpaceResult = Result<
	AddressSpace,
	| 'invalid-lattice'
	| 'invalid-provenance'
	| 'invalid-face'
	| 'open-solid'
	| 'non-manifold-face'
	| 'face-winding'
>;
