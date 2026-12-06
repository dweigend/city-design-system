import type { GraphDoc } from '../../core/dataflow';
import type {
	BodyFrameParameters,
	BodyInsertParameters,
	BodyPlacementParameters,
	BodyShellParameters
} from '../../domain/module-body';
import type { SpanParameters, SupportParameters } from '../../domain/module-connection';
import type { AddressSpaceParameters } from './address-space';
import type { BodyExtensionNode } from './body-model';
import { constraintSolveOp } from './constraint-solve';
import type { ConstraintSolveParameters } from './constraint-input';
import { growAlongAxisOp, type GrowthParameters } from './grow-along-axis';
import { heightBandsOp, type HeightBandsParameters } from './height-bands';
import { coreDockOp, type CoreDockParameters } from './core-dock';
import type { ExternalStairParameters } from './external-stair';
import { createBodyPlacementDoc } from './placement-doc';
import { readStairEdges, readStairNodes, readConstraintOutputs } from './pipeline-wiring';

/** Settings for the plan, connection, and bearing stages in the shared pipeline. */
export type ArchitecturePipelineParameters = Readonly<{
	addressSpace: AddressSpaceParameters;
	growth?: GrowthParameters;
	heightBands?: HeightBandsParameters;
	coreDock?: CoreDockParameters;
	constraints?: ConstraintSolveParameters;
	bodyOperations?: readonly BodyExtensionNode[];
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
	constraints,
	bodyOperations,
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
	const fills = readFillNodes(growth, heightBands, coreDock, constraints);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: 'address-space', op: 'address-space', params: addressSpace },
			...fills,
			{ id: 'occupied-site', op: 'occupied-site' },
			{ id: 'connect', op: 'connect', params: { suggestions } },
			{ id: 'bear', op: 'bear', params: { system } },
			...readStairNodes(stair),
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
						},
						{
							id: 'dock-below-grade',
							from: { node: coreDockOp.id, port: 'belowGrade' },
							to: { node: 'occupied-site', port: 'belowGrade' }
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
			...readConstraintOutputs(constraints),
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
		bodyShells,
		bodyOperations
	);
}

function readFillNodes(
	growth?: GrowthParameters,
	heightBands?: HeightBandsParameters,
	coreDock?: CoreDockParameters,
	constraints?: ConstraintSolveParameters
) {
	return [
		...(growth ? [{ id: growAlongAxisOp.id, op: growAlongAxisOp.id, params: growth }] : []),
		...(heightBands ? [{ id: heightBandsOp.id, op: heightBandsOp.id, params: heightBands }] : []),
		...(coreDock ? [{ id: coreDockOp.id, op: coreDockOp.id, params: coreDock }] : []),
		...constraintNodes(constraints)
	];
}
function constraintNodes(params?: ConstraintSolveParameters) {
	return params ? [{ id: constraintSolveOp.id, op: constraintSolveOp.id, params }] : [];
}
