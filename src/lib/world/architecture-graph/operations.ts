import { appendPhysicalBearings } from './physical-bearing-case';
import { readFrameConflict } from './placement-clearance';
import { readDockContact } from './dock-bearing';
import { createOpRegistry, type Op } from '../../core/dataflow';
import { createMemberGraph, runGravity, type GravityResult } from '../../domain/structure';
import {
	structuralSystems,
	type BearingLayout,
	type DockBearing,
	type ResolvedDockBearing,
	type StructuralLoadCase,
	type StructureSite
} from '../architecture-structure';
import type { FittedConnection } from '../../domain/module-connection';
import {
	readPortKey,
	readPortIndex,
	modulePorts,
	type ModuleBody,
	type ModulePort
} from '../../domain/module-body';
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
import { addressSpaceOp } from './address-space';
import type { Part } from '../../core/object';
import { appendSpanBearings } from './span-bearing-case';
import { readFoundations } from './foundations';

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
	version: '1',
	portSpecs: {
		inputs: [
			{ name: 'body', kind: 'body' },
			{ name: 'socket', kind: 'socket' }
		],
		outputs: [{ name: 'port', kind: 'port' }]
	},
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
	version: '2',
	portSpecs: {
		inputs: [{ name: 'site', kind: 'connection-site' }],
		outputs: [{ name: 'matches', kind: 'connection-specs' }]
	},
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
	version: '2',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'connection-site' },
			{ name: 'spec', kind: 'connection-spec' }
		],
		outputs: [{ name: 'clear', kind: 'boolean' }]
	},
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
	version: '4',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'connection-site' },
			{ name: 'placed', kind: 'connection-specs' },
			{ name: 'ends', kind: 'port-pair', optional: true }
		],
		outputs: [
			{ name: 'placed', kind: 'connection-specs' },
			{ name: 'connections', kind: 'connections' },
			{ name: 'placement', kind: 'connection-spec', optional: true }
		]
	},
	run(input, parameters) {
		const suggestions = parameters?.suggestions;
		if (suggestions !== undefined && typeof suggestions !== 'boolean')
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Connection suggestions must be a boolean'
			};
		const rejected = new Set(
			input.site.cutPorts?.flatMap(({ source, status }) =>
				status === 'rejected' ? [readPortKey(source)] : []
			)
		);
		const ends = [
			...input.placed.filter(({ source }) => source === 'placed').flatMap(({ ends }) => ends),
			...(input.ends ?? [])
		];
		const missing = ends.find((end) => rejected.has(readPortKey(end)));
		if (missing)
			return {
				ok: false,
				code: 'cut-port-rejected',
				message: `Cut rejected required port ${readPortKey(missing)}`
			};
		return {
			ok: true,
			value: architectureConnections.connect(input, { suggestions: suggestions ?? false })
		};
	}
} satisfies Op<ConnectionInput, ConnectionLayout, { suggestions?: boolean } | undefined>);

/** Addressed occupancy and fitted connections for bearing layout. */
export type BearInput = Readonly<{
	site: StructureSite;
	connections: readonly FittedConnection[];
	docks?: readonly DockBearing[];
}>;

/** The layout and graph to which the system assigns the occupied-cell loads. */
export type BearResult = StructuralLoadCase &
	Readonly<{
		layout: BearingLayout;
		foundations: readonly Part[];
		dockContacts?: readonly ResolvedDockBearing[];
	}>;

/** Lays out the selected bearings and resolves the graph and its load case. */
export const bearOp = Object.freeze({
	id: 'bear' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['site', 'connections', 'docks']),
		outputs: Object.freeze(['layout', 'graph', 'loads', 'transfers', 'foundations'])
	}),
	version: '9',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'structure-site' },
			{ name: 'connections', kind: 'connections' },
			{ name: 'docks', kind: 'dock-bearings', optional: true }
		],
		outputs: [
			{ name: 'layout', kind: 'bearing-layout' },
			{ name: 'graph', kind: 'member-graph' },
			{ name: 'loads', kind: 'loads' },
			{ name: 'transfers', kind: 'transfers', optional: true },
			{ name: 'foundations', kind: 'parts' }
		]
	},
	checkpoint: {
		save({ graph, ...result }: BearResult) {
			const { joints, members, definitions } = graph;
			return { ...result, graph: { joints, members, definitions } };
		},
		restore(snapshot: unknown) {
			const { graph, ...result } = snapshot as Omit<BearResult, 'graph'> & {
				graph: Parameters<typeof createMemberGraph>[0];
			};
			return { ...result, graph: createMemberGraph(graph) };
		}
	},
	run: ({ site, connections, docks }, { system }) => {
		if (!structuralSystems.has(system))
			return {
				ok: false as const,
				code: 'unknown-system' as const,
				message: `Unknown structural system "${system}"`
			};
		const rejected = new Set(
			site.cutPorts
				?.filter(({ status }) => status === 'rejected')
				.map(({ source }) => readPortKey(source))
		);
		const ports = readPortIndex(site.bodies);
		const resolved = [];
		for (const { id, core: coreRef, port: dockRef } of docks ?? []) {
			const core = ports.get(readPortKey(coreRef));
			const port = ports.get(readPortKey(dockRef));
			const contact = core && port && readDockContact(core, port);
			if (
				system !== 'stack' ||
				rejected.has(readPortKey(coreRef)) ||
				rejected.has(readPortKey(dockRef)) ||
				!core ||
				!port ||
				port.owner !== id ||
				!contact ||
				site.occupancy.get(core.role.cell ?? '') !== core.owner ||
				site.occupancy.get(port.role.cell ?? '') !== id
			)
				return {
					ok: false as const,
					code: 'invalid-dock-bearing' as const,
					message: `Dock ${id} has no physical bearing between ${coreRef.module} and ${dockRef.module}`
				};
			resolved.push({ id, core, port, ...contact });
		}
		const occupied = resolved.length ? { ...site, docks: resolved } : site;
		let layout: BearingLayout;
		try {
			layout = structuralSystems.layoutBearings(system, occupied);
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return {
				ok: false as const,
				code: 'invalid-bearing-layout' as const,
				message: error.message
			};
		}
		const base = structuralSystems.resolveStructure(system, layout, connections, occupied);
		const collision =
			system === 'frame' && readFrameConflict(base.graph, site.placementSolids ?? []);
		if (collision)
			return { ok: false as const, code: 'frame-collision' as const, message: collision };
		const result = appendSpanBearings(site, layout, base);
		if (typeof result === 'string')
			return { ok: false as const, code: 'invalid-span-bearing' as const, message: result };
		let physical;
		try {
			physical = appendPhysicalBearings(site, result, system);
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return { ok: false, code: 'invalid-bearing-layout', message: error.message };
		}
		return {
			ok: true,
			value: {
				layout,
				...physical.loadCase,
				...(resolved.length && { dockContacts: resolved }),
				foundations: [
					...readFoundations(
						site.site,
						site.occupancy,
						system === 'frame' ? layout : undefined,
						site.bodies
					),
					...(site.spanFootings ?? []),
					...physical.footings
				]
			}
		};
	}
} satisfies Op<
	BearInput,
	BearResult,
	{ system: string },
	| 'unknown-system'
	| 'invalid-dock-bearing'
	| 'invalid-span-bearing'
	| 'invalid-bearing-layout'
	| 'frame-collision'
>);

/** Routes loads on a member graph, honoring explicit transfers if supplied. */
export const gravityOp = Object.freeze({
	id: 'gravity' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['graph', 'loads', 'transfers']),
		outputs: Object.freeze(['gravity'])
	}),
	version: '1',
	portSpecs: {
		inputs: [
			{ name: 'graph', kind: 'member-graph' },
			{ name: 'loads', kind: 'loads' },
			{ name: 'transfers', kind: 'transfers', optional: true }
		],
		outputs: [{ name: 'gravity', kind: 'gravity' }]
	},
	run: ({ graph, loads, transfers }) => ({ ok: true, value: runGravity(graph, loads, transfers) })
} satisfies Op<StructuralLoadCase, GravityResult, undefined>);

export const architectureBaseOps = [
	addressSpaceOp,
	definePortOp,
	matchPortsOp,
	checkClearanceOp,
	connectOp,
	bearOp,
	gravityOp
] as const;

/** Ordered operations from addressed site construction through gravity analysis. */
export const architectureGraph = createOpRegistry(architectureBaseOps);
