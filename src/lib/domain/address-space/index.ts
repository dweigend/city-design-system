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

/** Rebinds lookups over a detached copy of cells already validated by createAddressSpace. */
export { restoreAddressSpace } from './boundary';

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
	/** A child address derived from the parent and stable split side (PT-4). */
	ChildAddressEntry,
	/** Split children keyed by parent, with retired addresses never reissued. */
	ChildAddressMap,
	/** One cyclic outward face and its triangles. */
	FacePatch,
	/** One unit with its grouping ID, provenance and ground joints. */
	AddressCell,
	/** Ordered cells and their address and bay lookups. */
	AddressSpace,
	/** Address space or a declared validation failure. */
	AddressSpaceResult
} from './types';

export {
	/** Computes exact signed volume from the validated Float64 boundary. Returns undefined for a missing
	 * address. Rounds to the nearest liter with half liters rounded up (PN-4). Results range
	 * from zero to Number.MAX_SAFE_INTEGER. Values outside that range throw RangeError. */
	readCellVolume
} from './volume';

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

/** Detached face-connected components of matching cells, regardless of bay, level or parcel.
 * When `candidates` is supplied, only those addresses are tested without scanning the whole space.
 * Cells are sorted by UTF-16 address, and components are ordered by their smallest address (PD-7). */
export function readClusters(
	space: AddressSpace,
	predicate: (cell: AddressCell) => boolean,
	candidates?: Iterable<CellRef>
): readonly (readonly CellRef[])[] {
	const source =
		candidates === undefined
			? space.cells
			: [...new Set(candidates)].flatMap((id) => {
					const cell = space.cell(id);
					return cell ? [cell] : [];
				});
	const matching = source.filter(predicate).map(({ id }) => id);
	const remaining = new Set(matching);
	const clusters: CellRef[][] = [];
	for (const start of matching.sort()) {
		if (!remaining.delete(start)) continue;
		const cluster = [start];
		for (const cell of cluster)
			for (const neighbor of readNeighbors(space, cell))
				if (remaining.delete(neighbor)) cluster.push(neighbor);
		clusters.push(cluster.sort());
	}
	return clusters;
}

/** Units owned by a bay or parent, in address-space order. */
export function readBayCells(space: AddressSpace, bayId: string): readonly AddressCell[] {
	return space.bayCells(bayId);
}
