/** Module: Registers the shared operations of the architecture graph. */

import { createOpRegistry, type Op } from '../../core/dataflow';
import type { LatticeVariant } from '../../domain/city-volume';
import { modulePorts, type ModuleBody, type ModulePort } from '../../domain/module-body';
import {
	moduleConnections,
	type ConnectionSite,
	type ConnectionSpec
} from '../../domain/module-connection';
import {
	architectureConnections,
	type ConnectionInput,
	type ConnectionLayout
} from '../architecture-connections';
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
	id: 'address-space' as const,
	ports: Object.freeze({ inputs: Object.freeze(['plan']), outputs: Object.freeze(['site']) }),
	run: (input, { lattice, sizing }) => createArchitectureSite(input, lattice, sizing)
} satisfies Op<
	PlanInput,
	ArchitectureSite,
	AddressSpaceParameters,
	Extract<ArchitectureSiteResult, { ok: false }>['code']
>);

/** One module owner and one outer face on which to define an aperture. */
export type DefinePortInput = Readonly<{
	body: Pick<ModuleBody, 'id' | 'patches'>;
	socket: string;
}>;

/** Defines the module's oriented port or declares that the patch cannot dock. */
export const definePortOp = Object.freeze({
	id: 'define-port' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['body', 'socket']),
		outputs: Object.freeze(['port'])
	}),
	run: ({ body, socket }) => {
		const port = modulePorts.definePort(body, socket);
		return port
			? { ok: true, value: port }
			: { ok: false, code: 'invalid-port', message: 'Expected a dockable outer module face' };
	}
} satisfies Op<DefinePortInput, ModulePort, undefined, 'invalid-port'>);

/** Finds compatible port pairs in catalog order. */
export const matchPortsOp = Object.freeze({
	id: 'match-ports' as const,
	ports: Object.freeze({ inputs: Object.freeze(['site']), outputs: Object.freeze(['matches']) }),
	run: (site) => ({ ok: true, value: moduleConnections.matchPorts(site) })
} satisfies Op<ConnectionSite, readonly ConnectionSpec[], undefined>);

/** A concrete connector and the addressed bodies and occupancy it must fit. */
export type ClearanceInput = Readonly<{ site: ConnectionSite; spec: ConnectionSpec }>;

/** Checks the candidate's fit and clearance against its current ends and occupancy. */
export const checkClearanceOp = Object.freeze({
	id: 'check-clearance' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['site', 'spec']),
		outputs: Object.freeze(['clear'])
	}),
	run: ({ site, spec }) => {
		const result = moduleConnections.checkClearance(spec, site);
		return result.clear
			? { ok: true, value: true }
			: { ok: false, code: 'connection-rejected', message: result.reason };
	}
} satisfies Op<ClearanceInput, true, undefined, 'connection-rejected'>);

/** Fits explicit placements and, when enabled, adds compatible suggestions. */
export const connectOp = Object.freeze({
	id: 'connect' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['site', 'placed', 'ends']),
		outputs: Object.freeze(['placed', 'connections', 'placement'])
	}),
	run: (input, parameters) => ({
		ok: true,
		value: architectureConnections.connect(input, parameters)
	})
} satisfies Op<ConnectionInput, ConnectionLayout, { suggestions: boolean }>);

/** Ordered operations from addressed site construction through connection fitting. */
export const architectureGraph = createOpRegistry([
	addressSpaceOp,
	definePortOp,
	matchPortsOp,
	checkClearanceOp,
	connectOp
]);
