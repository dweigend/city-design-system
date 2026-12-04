/** Module: Registers the shared operations of the architecture graph. */

import { createOpRegistry, type Op } from '../../core/dataflow';
import { runGravity, type GravityResult } from '../../domain/structure';
import {
	structuralSystems,
	type BearingLayout,
	type StructuralLoadCase,
	type StructureSite
} from '../architecture-structure';
import type { FittedConnection } from '../../domain/module-connection';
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

/** Addressed occupancy and fitted connections for bearing layout. */
export type BearInput = Readonly<{
	site: StructureSite;
	connections: readonly FittedConnection[];
}>;

/** The layout and graph to which the system assigns the occupied-cell loads. */
export type BearResult = StructuralLoadCase & Readonly<{ layout: BearingLayout }>;

/** Lays out the selected bearings and resolves the graph and its load case. */
export const bearOp = Object.freeze({
	id: 'bear' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['site', 'connections']),
		outputs: Object.freeze(['layout', 'graph', 'loads', 'transfers'])
	}),
	run: ({ site, connections }, { system }) => {
		if (!structuralSystems.has(system))
			return {
				ok: false as const,
				code: 'unknown-system' as const,
				message: `Unknown structural system "${system}"`
			};
		const layout = structuralSystems.layoutBearings(system, site);
		return {
			ok: true,
			value: { layout, ...structuralSystems.resolveStructure(system, layout, connections, site) }
		};
	}
} satisfies Op<BearInput, BearResult, { system: string }, 'unknown-system'>);

/** Routes loads on a member graph, honoring explicit transfers if supplied. */
export const gravityOp = Object.freeze({
	id: 'gravity' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['graph', 'loads', 'transfers']),
		outputs: Object.freeze(['gravity'])
	}),
	run: ({ graph, loads, transfers }) => ({ ok: true, value: runGravity(graph, loads, transfers) })
} satisfies Op<StructuralLoadCase, GravityResult, undefined>);

/** Ordered operations from addressed site construction through gravity analysis. */
export const architectureGraph = createOpRegistry([
	addressSpaceOp,
	definePortOp,
	matchPortsOp,
	checkClearanceOp,
	connectOp,
	bearOp,
	gravityOp
]);
