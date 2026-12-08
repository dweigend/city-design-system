import type { Vec3 } from '../../core/geometry';

/** A stable address for one spatial unit. The lattice adapter uses the solid ID. */
export type CellRef = string;

/** A split child uses a stable address derived from its parent and side (PT-4). */
export type ChildAddressEntry = Readonly<{ parent: CellRef; side: string; child: CellRef }>;

/** Split provenance keyed by parent. A split records its children and never reissues retired IDs. */
export type ChildAddressMap = ReadonlyMap<CellRef, readonly ChildAddressEntry[]>;

/** Source plan cells and parcels touched by each lattice solid, keyed by its address. */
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

/** An addressable spatial unit with a bay or parent group, source columns, parcels and ground joints. */
export type AddressCell = Readonly<{
	id: CellRef;
	bay: string;
	planCells: readonly string[];
	parcels: readonly string[];
	level: number;
	/** Number of bands below natural ground. Above-ground units have depth zero. */
	depth: number;
	groundJoints: readonly string[];
	joints: readonly string[];
	faces: readonly FacePatch[];
}>;

/** An ordered set of addressable spatial units, with address and group lookups. */
export type AddressSpace = Readonly<{
	cells: readonly AddressCell[];
	cell(id: CellRef): AddressCell | undefined;
	boundary(id: CellRef): readonly FacePatch[];
	bayCells(bay: string): readonly AddressCell[];
}>;

export type AddressFault =
	| 'invalid-lattice'
	| 'invalid-provenance'
	| 'invalid-face'
	| 'open-solid'
	| 'disconnected-shell'
	| 'non-manifold-face'
	| 'face-winding';

export type AddressResult<T> =
	Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: AddressFault; message: string }>;

/** Address space or the reason the lattice or its provenance cannot be addressed. */
export type AddressSpaceResult = AddressResult<AddressSpace>;
