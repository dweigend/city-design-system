import {
	createGraphEvaluator,
	createOpRegistry,
	type GraphDoc,
	type GraphOptions,
	type Op
} from '../../core/dataflow';
import type { Part } from '../../core/object';
import {
	readModuleBodies,
	type BodyFrameParameters,
	type BodyInsertParameters,
	type BodyPlacementParameters,
	type BodyShellParameters,
	type Occupancy
} from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import type { StructureSite } from '../architecture-structure';
import type { AddressSpaceParameters } from './address-space';
import { readFoundedOccupancy, readFoundations } from './foundations';
import { operations } from './operations';
import { growAlongAxisOp, type GrowthParameters } from './grow-along-axis';
import { heightBandsOp, type HeightBandsParameters } from './height-bands';
import { coreDockOp, type CoreDockParameters } from './core-dock';
import { externalStairOp, type ExternalStairParameters } from './external-stair';
import { bodyFrameOp, bodyPlacementOp, bodyStateOp, placedSiteOp } from './body-placement';
import { readUnorderedInsert } from './insert-order';
import { bodySupportOp } from './body-support';
import type { SpanParameters, SupportParameters } from '../../domain/module-connection';
import { bodySpanOp } from './body-span';
import { bodyInsertOp } from './body-insert';
import { bodyShellOp } from './body-shell';
import { createBodyPlacementDoc } from './placement-doc';

type OccupiedSiteInput = Readonly<{ site: ArchitectureSite; occupancy: Occupancy }>;
type OccupiedSite = Readonly<{
	connectionSite: StructureSite;
	structureSite: StructureSite;
	occupancy: Occupancy;
	foundations: readonly Part[];
}>;

/** Builds the shared connection and structure views of an occupied architecture site. */
export function createOccupiedSite(
	{ site, occupancy: seed }: OccupiedSiteInput,
	bodies?: StructureSite['bodies']
): OccupiedSite {
	const occupancy = readFoundedOccupancy(site, seed);
	const moduleSite = { ...site, rights: site.rights ?? [] };
	const occupied = {
		site: moduleSite,
		occupancy,
		bodies: bodies ?? readModuleBodies(moduleSite, occupancy)
	};
	return {
		connectionSite: occupied,
		structureSite: occupied,
		occupancy,
		foundations: readFoundations(site, occupancy)
	};
}

// The pipeline composes existing addressed cells and occupancy before the connector and bearing ops.
/** Derives occupied module bodies once for connection and bearing operations. */
export const occupiedSiteOp = Object.freeze({
	id: 'occupied-site' as const,
	ports: {
		inputs: ['site', 'occupancy'],
		outputs: ['connectionSite', 'structureSite', 'occupancy', 'foundations']
	},
	version: '3',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' }
		],
		outputs: [
			{ name: 'connectionSite', kind: 'connection-site' },
			{ name: 'structureSite', kind: 'structure-site' },
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'foundations', kind: 'parts' }
		]
	},
	run: (input) => ({ ok: true, value: createOccupiedSite(input) }),
	checkpoint: {
		save: ({ structureSite }) => structureSite.bodies,
		restore: (snapshot, input) => createOccupiedSite(input, snapshot as StructureSite['bodies'])
	}
} satisfies Op<OccupiedSiteInput, OccupiedSite, undefined>);

/** Registry for the architecture pipeline, including its occupancy adapter. */
export const architecturePipelineRegistry = createOpRegistry([
	...operations,
	growAlongAxisOp,
	occupiedSiteOp,
	externalStairOp,
	heightBandsOp,
	coreDockOp,
	bodyStateOp,
	bodyFrameOp,
	bodyPlacementOp,
	bodyShellOp,
	bodyInsertOp,
	bodySpanOp,
	bodySupportOp,
	placedSiteOp
]);

/** Settings for the plan, connection, and bearing stages in the shared pipeline. */
export type ArchitecturePipelineParameters = Readonly<{
	addressSpace: AddressSpaceParameters;
	growth?: GrowthParameters;
	heightBands?: HeightBandsParameters;
	coreDock?: CoreDockParameters;
	bodyFrames?: readonly BodyFrameParameters[];
	bodyPlacements?: readonly BodyPlacementParameters[];
	bodyInserts?: readonly BodyInsertParameters[];
	bodySpans?: readonly SpanParameters[];
	bodySupports?: readonly SupportParameters[];
	/** Clearance shells captured from placed cores before any attachment (#231). */
	bodyShells?: readonly BodyShellParameters[];
	/** An external stair laid along the facade between bearing and gravity (#205). */
	stair?: ExternalStairParameters;
	suggestions: boolean;
	system: string;
}>;

/** Wires the plan, occupancy and placements through addressing, connections, bearings and gravity. */
export function createArchitecturePipelineDoc({
	addressSpace,
	growth,
	heightBands,
	coreDock,
	bodyFrames,
	bodyPlacements,
	bodyInserts,
	bodySpans,
	bodySupports,
	bodyShells,
	stair,
	suggestions,
	system
}: ArchitecturePipelineParameters): GraphDoc {
	const load = stair ? 'external-stair' : 'bear';
	const fills = [
		...(growth ? [{ id: growAlongAxisOp.id, op: growAlongAxisOp.id, params: growth }] : []),
		...(heightBands ? [{ id: heightBandsOp.id, op: heightBandsOp.id, params: heightBands }] : []),
		...(coreDock ? [{ id: coreDockOp.id, op: coreDockOp.id, params: coreDock }] : [])
	];
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'address-space', op: 'address-space', params: addressSpace },
			...fills,
			{ id: 'occupied-site', op: 'occupied-site' },
			{ id: 'connect', op: 'connect', params: { suggestions } },
			{ id: 'bear', op: 'bear', params: { system } },
			...(stair ? [{ id: 'external-stair', op: 'external-stair', params: stair }] : []),
			{ id: 'gravity', op: 'gravity' }
		],
		inputs: [
			{ id: 'plan', kind: 'plan', to: { node: 'address-space', port: 'plan' } },
			{
				id: 'occupancy',
				kind: 'occupancy',
				to: { node: fills[0]?.id ?? 'occupied-site', port: 'occupancy' }
			},
			...(growth
				? [{ id: 'edits', kind: 'occupancy-edits', to: { node: 'grow-along-axis', port: 'edits' } }]
				: []),
			{ id: 'placed', kind: 'connection-specs', to: { node: 'connect', port: 'placed' } }
		],
		edges: [
			...fills.flatMap(({ id }, index) => [
				{
					id: id === growAlongAxisOp.id ? 'growth-site' : `${id}-site`,
					from: { node: 'address-space', port: 'site' },
					to: { node: id, port: 'site' }
				},
				{
					id: id === growAlongAxisOp.id ? 'grown-occupancy' : `${id}-occupancy`,
					from: { node: id, port: 'occupancy' },
					to: { node: fills[index + 1]?.id ?? 'occupied-site', port: 'occupancy' }
				}
			]),
			...(coreDock
				? [
						{
							id: 'dock-bearings',
							from: { node: coreDockOp.id, port: 'docks' },
							to: { node: 'bear', port: 'docks' }
						}
					]
				: []),
			{
				id: 'addressed-site',
				from: { node: 'address-space', port: 'site' },
				to: { node: 'occupied-site', port: 'site' }
			},
			{
				id: 'connection-site',
				from: { node: 'occupied-site', port: 'connectionSite' },
				to: { node: 'connect', port: 'site' }
			},
			{
				id: 'structure-site',
				from: { node: 'occupied-site', port: 'structureSite' },
				to: { node: 'bear', port: 'site' }
			},
			{
				id: 'fitted-connections',
				from: { node: 'connect', port: 'connections' },
				to: { node: 'bear', port: 'connections' }
			},
			...(stair ? readStairEdges() : []),
			{
				id: 'member-graph',
				from: { node: load, port: 'graph' },
				to: { node: 'gravity', port: 'graph' }
			},
			{
				id: 'loads',
				from: { node: load, port: 'loads' },
				to: { node: 'gravity', port: 'loads' }
			},
			{
				id: 'transfers',
				from: { node: load, port: 'transfers' },
				to: { node: 'gravity', port: 'transfers' }
			}
		],
		outputs: {
			site: { node: 'address-space', port: 'site' },
			occupancy: { node: 'occupied-site', port: 'occupancy' },
			foundations: { node: 'bear', port: 'foundations' },
			placed: { node: 'connect', port: 'placed' },
			connections: { node: 'connect', port: 'connections' },
			placement: { node: 'connect', port: 'placement' },
			layout: { node: 'bear', port: 'layout' },
			graph: { node: 'bear', port: 'graph' },
			loads: { node: 'bear', port: 'loads' },
			transfers: { node: 'bear', port: 'transfers' },
			gravity: { node: 'gravity', port: 'gravity' },
			...(coreDock && {
				corePorts: { node: coreDockOp.id, port: 'ports' },
				docks: { node: coreDockOp.id, port: 'docks' }
			}),
			...(stair && {
				stair: { node: 'external-stair', port: 'stair' },
				route: { node: 'external-stair', port: 'route' },
				loadGraph: { node: 'external-stair', port: 'graph' }
			})
		}
	};
	return createBodyPlacementDoc(
		doc,
		bodyPlacements ?? [],
		bodyFrames,
		bodyInserts,
		bodySpans,
		bodySupports,
		bodyShells
	);
}

/** The bearing site, layout and load case the external stair joins. */
function readStairEdges() {
	const into = (port: string, from: Readonly<{ node: string; port: string }>) => ({
		id: `stair-${port}`,
		from,
		to: { node: 'external-stair', port }
	});
	return [
		into('site', { node: 'occupied-site', port: 'structureSite' }),
		into('layout', { node: 'bear', port: 'layout' }),
		into('graph', { node: 'bear', port: 'graph' }),
		into('loads', { node: 'bear', port: 'loads' }),
		into('transfers', { node: 'bear', port: 'transfers' })
	];
}

/** Creates an architecture evaluator with a caller-owned cache and checkpoint driver. */
export function createArchitectureGraphEvaluator() {
	const driver = createGraphEvaluator(architecturePipelineRegistry);
	return Object.freeze({
		evaluateGraph(doc: GraphDoc, options: GraphOptions = {}) {
			const conflict = readUnorderedInsert(doc);
			return conflict ? { ok: false as const, ...conflict } : driver.evaluateGraph(doc, options);
		},
		advanceGraph(...args: Parameters<typeof driver.advanceGraph>) {
			const conflict = readUnorderedInsert(args[0]);
			return conflict ? { status: 'error' as const, ...conflict } : driver.advanceGraph(...args);
		}
	});
}

/** Evaluates an architecture graph with the shared core driver and the registered operations. */
export function readArchitectureGraph(
	doc: GraphDoc,
	options: GraphOptions = {},
	evaluator = createArchitectureGraphEvaluator()
) {
	return evaluator.evaluateGraph(doc, options);
}
