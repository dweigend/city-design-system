/** Module: Addresses each lattice solid and its oriented boundary patches. */

import type { CityLattice } from '../city-volume';
import { readAddressSpace } from './boundary';
import type {
	AddressCell,
	AddressSpace,
	AddressSpaceResult,
	CellRef,
	SolidProvenance
} from './types';

/** Normal and centre readers for loops in world meters. */
export {
	/** Returns the outward unit normal of a wound loop. */
	readLoopNormal,
	/** Returns the vertex mean of a loop. */
	readLoopCentre
} from './loop';

export type {
	/** Atomic address, equal to a lattice solid ID. */
	CellRef,
	/** Source plan cells and parcels of each solid. */
	SolidProvenance,
	/** One cyclic outward face and its triangles. */
	FacePatch,
	/** One atomic cell with its bay, source columns and ground joints. */
	AddressCell,
	/** Ordered cells and their address and bay lookups. */
	AddressSpace,
	/** Address space or a declared validation failure. */
	AddressSpaceResult
} from './types';

/** Builds atomic solid addresses and verifies closed, outward, consistently paired faces. */
export function createAddressSpace(
	lattice: CityLattice,
	provenance: SolidProvenance
): AddressSpaceResult {
	return readAddressSpace(lattice, provenance);
}

/** Distinct atomic cells across the faces of a cell, in inherited face order. */
export function readNeighbours(space: AddressSpace, cellId: CellRef): readonly CellRef[] {
	return [
		...new Set(space.boundary(cellId).flatMap(({ across }) => (across === null ? [] : [across])))
	];
}

/** Atomic cells owned by a bay, in lattice solid order. */
export function readBayCells(space: AddressSpace, bayId: string): readonly AddressCell[] {
	return space.bayCells(bayId);
}
