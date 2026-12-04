/** Module: Addresses spatial units and their oriented boundary patches. */

import type { CityLattice } from '../city-volume';
import { readAddressSpace } from './boundary';
import type {
	AddressCell,
	AddressSpace,
	AddressSpaceResult,
	CellRef,
	SolidProvenance
} from './types';

/** Normal and center readers for loops in world meters. */
export {
	/** Returns the outward unit normal of a wound loop. */
	readLoopNormal,
	/** Returns the vertex mean of a loop. */
	readLoopCenter
} from './loop';

export type {
	/** Stable address of one spatial unit. */
	CellRef,
	/** Source plan cells and parcels of each solid. */
	SolidProvenance,
	/** One cyclic outward face and its triangles. */
	FacePatch,
	/** One unit with its grouping ID, provenance and ground joints. */
	AddressCell,
	/** Ordered cells and their address and bay lookups. */
	AddressSpace,
	/** Address space or a declared validation failure. */
	AddressSpaceResult
} from './types';

/** Addresses the solids supplied by a lattice and verifies their closed, outward faces. */
export function createAddressSpace(
	lattice: CityLattice,
	provenance: SolidProvenance
): AddressSpaceResult {
	return readAddressSpace(lattice, provenance);
}

/** Distinct units across the faces of a cell, in inherited face order. */
export function readNeighbors(space: AddressSpace, cellId: CellRef): readonly CellRef[] {
	return [
		...new Set(space.boundary(cellId).flatMap(({ across }) => (across === null ? [] : [across])))
	];
}

/** Units owned by a bay or parent, in address-space order. */
export function readBayCells(space: AddressSpace, bayId: string): readonly AddressCell[] {
	return space.bayCells(bayId);
}
