import type { AddressSpace } from '../../domain/address-space';
import type { Parcel } from '../../domain/cell-space';
import type { CityLattice, StructuralColumn } from '../../domain/city-volume';
import type { BuildingRights, ModulePassportRegister } from '../../domain/module-body';

/** Ordered columns and the lattice and address space built over them. */
export type ArchitectureSite = Readonly<{
	columns: readonly StructuralColumn[];
	lattice: CityLattice;
	space: AddressSpace;
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>;
	/** Explicit shared holdings supplied by a nested plan. */
	rights?: BuildingRights;
	passport?: ModulePassportRegister;
	/** Selected carrier outlines in nested plan order. */
	parcels?: readonly Parcel[];
}>;
