import type { GraphEdge, GraphNode, Op } from '../../core/dataflow';
import { TerrainGrid } from '../../domain/terrain-grid';
import type { Occupancy } from '../../domain/module-body';
import type { ConnectionSpec } from '../../domain/module-connection';
import type { ArchitectureSite, PlanInput } from '../architecture-site';

const bayId = 'vacant-bay';
const wingId = 'vacant-wing';
const upperId = 'vacant-upper';

function readStudyPlan(): PlanInput {
	return {
		kind: 'carrier',
		grid: TerrainGrid.create({
			variant: 'square',
			seed: 1,
			parameters: { cellSize: 5 },
			site: { origin: [20, 10], bearing: 0, length: 10, width: 10 },
			heightAt: () => 0
		}),
		levels: 2,
		passport: {
			version: 'module-passports/1',
			bodies: {
				[bayId]: {
					infrastructure: {
						ports: [{ id: 'supply', socket: 'roof', service: 'water', direction: 'in' }]
					}
				}
			}
		}
	};
}

export const subsurfaceStudyPlanOp = {
	id: 'subsurface-study-plan' as const,
	ports: { inputs: [], outputs: ['plan', 'placed'] },
	portSpecs: {
		inputs: [],
		outputs: [
			{ name: 'plan', kind: 'plan' },
			{ name: 'placed', kind: 'connection-specs' }
		]
	},
	run: () => ({ ok: true, value: { plan: readStudyPlan(), placed: [] } })
} satisfies Op<undefined, { plan: PlanInput; placed: readonly ConnectionSpec[] }, undefined>;

export const subsurfaceStudyCellsOp = {
	id: 'subsurface-study-cells' as const,
	ports: { inputs: ['site'], outputs: ['occupancy'] },
	portSpecs: {
		inputs: [{ name: 'site', kind: 'site' }],
		outputs: [{ name: 'occupancy', kind: 'occupancy' }]
	},
	run({ space }) {
		const bay = space.cells.find(({ level }) => level === 0);
		const wing = bay?.faces
			.map(({ across }) => across && space.cell(across))
			.find((cell) => cell && cell.level === 0);
		const upper =
			wing &&
			wing.faces
				.map(({ across }) => across && space.cell(across))
				.find((cell) => cell && cell.level === 1);
		if (!bay || !wing || !upper)
			throw new RangeError('Study needs adjacent bays and an upper cell');
		return {
			ok: true,
			value: new Map([
				[bay.id, bayId],
				[wing.id, wingId],
				[upper.id, upperId]
			])
		};
	}
} satisfies Op<ArchitectureSite, Occupancy, undefined>;

export const subsurfaceStructureNodes: readonly GraphNode[] = [
	{ id: 'study-plan', op: subsurfaceStudyPlanOp.id },
	{
		id: 'address-space',
		op: 'address-space',
		params: { lattice: 'box', sizing: { datumZ: 0, levelHeightM: 3 } }
	},
	{ id: 'study-cells', op: subsurfaceStudyCellsOp.id },
	{ id: 'occupied-site', op: 'occupied-site' },
	{ id: 'connect', op: 'connect', params: { suggestions: true } },
	{ id: 'bear', op: 'bear', params: { system: 'stack' } }
];

export function readSubsurfaceStructureEdges(
	edge: (from: string, output: string, to: string, input: string) => GraphEdge
) {
	return [
		edge('study-plan', 'plan', 'address-space', 'plan'),
		edge('study-plan', 'placed', 'connect', 'placed'),
		edge('address-space', 'site', 'study-cells', 'site'),
		edge('address-space', 'site', 'occupied-site', 'site'),
		edge('study-cells', 'occupancy', 'occupied-site', 'occupancy'),
		edge('occupied-site', 'structureSite', 'bear', 'site'),
		edge('occupied-site', 'structureSite', 'subsurface-site', 'structure'),
		edge('occupied-site', 'structureSite', 'volume-passport', 'structure'),
		edge('occupied-site', 'connectionSite', 'connect', 'site'),
		edge('connect', 'connections', 'bear', 'connections'),
		edge('bear', 'foundations', 'subsurface-site', 'foundations')
	];
}

export const subsurfaceVolumeIds = [bayId, wingId, upperId] as const;
