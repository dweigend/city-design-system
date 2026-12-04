import type { Op } from '../../core/dataflow';
import { createAddressSpace, type SolidProvenance } from '../../domain/address-space';
import type { AddressLatticeVariant } from '../../domain/city-volume';
import {
	createArchitectureSite,
	type ArchitectureSite,
	type ArchitectureSiteResult,
	type ArchitectureSizing,
	type PlanInput
} from '../architecture-site';

/** Lattice choice and dimensional parameters of the address-space node. */
export type AddressSpaceParameters = Readonly<{
	lattice: AddressLatticeVariant;
	sizing: ArchitectureSizing;
	/** Whole storeys above the plan, overriding its nominal height. */
	storeys?: number;
}>;

type AddressCheckpoint = Omit<ArchitectureSite, 'space'> & { provenance: SolidProvenance };

const addressCheckpoint = {
	save({ space, ...site }: ArchitectureSite): AddressCheckpoint {
		return {
			...site,
			provenance: new Map(
				space.cells.map(({ id, planCells, parcels }) => [id, { planCells, parcels }])
			)
		};
	},
	restore(snapshot: unknown): ArchitectureSite {
		const { provenance, ...site } = snapshot as AddressCheckpoint;
		const space = createAddressSpace(site.lattice, provenance);
		if (!space.ok) throw new RangeError(space.message);
		return { ...site, space: space.value };
	}
};

/** Builds columns, lattice and addresses for the supplied lattice solids from a plan. */
export const addressSpaceOp = Object.freeze({
	id: 'address-space' as const,
	ports: Object.freeze({ inputs: Object.freeze(['plan']), outputs: Object.freeze(['site']) }),
	version: '2',
	portSpecs: {
		inputs: [{ name: 'plan', kind: 'plan' }],
		outputs: [{ name: 'site', kind: 'site' }]
	},
	checkpoint: addressCheckpoint,
	run: (input, { lattice, sizing, storeys }) =>
		createArchitectureSite(input, lattice, { ...sizing, storeys: storeys ?? sizing.storeys })
} satisfies Op<
	PlanInput,
	ArchitectureSite,
	AddressSpaceParameters,
	Extract<ArchitectureSiteResult, { ok: false }>['code']
>);
