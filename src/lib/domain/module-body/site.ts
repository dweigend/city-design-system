import type { AddressSpace } from '../address-space';

export type BuildingRights = readonly (readonly string[])[];

export type ModuleSite = Readonly<{
	space: AddressSpace;
	rights: BuildingRights;
	lattice?: Readonly<{ nodes: readonly Readonly<{ id: string; foundationFoot?: boolean }>[] }>;
	/** Opaque passport data passed through by the site owner. */
	passport?: unknown;
}>;
