/** Module: Registers the shared operations of the architecture graph. */

import { createOpRegistry, type Op } from '../../core/dataflow';
import type { LatticeVariant } from '../../domain/city-volume';
import {
	createArchitectureSite,
	type ArchitectureSite,
	type ArchitectureSiteResult,
	type ArchitectureSizing,
	type PlanInput
} from '../architecture-site';

/** Lattice choice and dimensional parameters of the address-space node. */
export type AddressSpaceParameters = Readonly<{
	lattice: LatticeVariant;
	sizing: ArchitectureSizing;
}>;

/** Builds columns, lattice and addresses for the supplied lattice solids from a plan. */
export const addressSpaceOp = Object.freeze({
	id: 'address-space',
	ports: Object.freeze({ inputs: Object.freeze(['plan']), outputs: Object.freeze(['site']) }),
	run: (input, { lattice, sizing }) => createArchitectureSite(input, lattice, sizing)
} satisfies Op<
	PlanInput,
	ArchitectureSite,
	AddressSpaceParameters,
	Extract<ArchitectureSiteResult, { ok: false }>['code']
>);

/** The ordered architecture operation registry, starting with the address space. */
export const architectureGraph = createOpRegistry([addressSpaceOp]);
