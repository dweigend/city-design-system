import { encodeKey } from '../../core/ref';
import type { GraphDoc, GraphEdge } from '../../core/dataflow';
import type { TerrainMode } from '../../domain/subsurface';
import {
	siteAddress,
	cultural,
	owner,
	vacancy,
	plants,
	faces,
	works,
	renewal
} from './subsurface-fixture-example';
import {
	readSubsurfaceStructureEdges,
	subsurfaceStructureNodes,
	subsurfaceVolumeIds
} from './subsurface-structure-example';

const output = (node: string, port: string) => ({ node, port });
const edge = (fromNode: string, fromPort: string, toNode: string, toPort: string): GraphEdge => ({
	id: encodeKey([fromNode, fromPort, toNode, toPort]),
	from: output(fromNode, fromPort),
	to: output(toNode, toPort)
});

function organic<F>(frontier: readonly F[], budget: number = frontier.length) {
	return { version: 'organic-growth/1', frontier, budget };
}

export function createIntegratedSubsurfaceDoc(mode: TerrainMode = 'terrace'): GraphDoc {
	return {
		format: 'dataflow/1',
		nodes: [
			...subsurfaceStructureNodes,
			{
				id: 'subsurface-site',
				op: 'subsurface-site',
				params: {
					version: 'subsurface/1',
					...works,
					terrain: { mode, datumZ: 0, origin: [0, 0], grade: [0.09, 0.02] }
				}
			},
			{
				id: 'volume-passport',
				op: 'volume-passport',
				params: {
					version: 'volume-passports/1',
					occupied: {
						siteAddress,
						uses: Object.fromEntries(
							subsurfaceVolumeIds.map((id) => [
								id,
								{
									use: 'vacant',
									owner,
									material: 'masonry'
								}
							])
						)
					},
					merges: [
						{
							sources: ['vacant-bay', 'vacant-wing'],
							target: { address: 'shared-ground', siteAddress, owner }
						},
						{
							sources: ['shared-ground', 'vacant-upper'],
							target: { address: 'shared-volume', siteAddress, owner }
						}
					],
					renewals: [{ source: cultural, target: renewal }]
				}
			},
			{
				id: 'root-down',
				op: 'root-down',
				params: organic([
					{
						address: 'cantilever-root',
						position: [0.65, 4.7, 5.5],
						loadKn: 48,
						feeders: [{ address: 'cantilever-wing', position: [0.65, 5.8, 6.7], loadKn: 17 }]
					}
				])
			},
			{
				id: 'divide-tissue',
				op: 'divide-tissue',
				params: organic([
					{ address: 'vacant-frontier', bounds: { min: [0, 1, 1], max: [3, 4, 5] }, vacancy },
					{ address: 'vacant-upper-frontier', bounds: { min: [1, 1, 5], max: [4, 4, 7] }, vacancy }
				])
			},
			{
				id: 'sprout-spiral',
				op: 'sprout-spiral',
				params: organic([0, 1, 2].map((rank) => ({ address: 'upper-core', core: [2, 1, 5], rank })))
			},
			{
				id: 'reach-for-light',
				op: 'reach-for-light',
				params: organic([
					{
						address: 'roof-frontier',
						position: [2, 1, 5],
						sunDirection: [1, 0.5, 2],
						exposure: 0.8,
						vacancy
					}
				])
			},
			{
				id: 'forage-network',
				op: 'forage-network',
				params: {
					...organic([{ address: 'root-source', position: [-5, 0.85, -2.3], service: 'root' }]),
					sinks: [{ address: 'root-sink', position: [4.5, 0.85, -2.3], service: 'root' }]
				}
			},
			{
				id: 'digest-and-fruit',
				op: 'digest-and-fruit',
				params: organic([
					{ address: 'salvage', kind: 'reclaim', source: cultural },
					{
						address: 'fruit',
						kind: 'fruit',
						material: 'masonry',
						nutrientKg: 0.02,
						target: {
							...renewal,
							address: 'new-garden-store',
							cells: ['garden-store-cell'],
							use: 'storage',
							volumeM3: 0.12
						}
					}
				])
			},
			{ id: 'branching-vegetation', op: 'branching-vegetation', params: organic(plants) },
			{ id: 'surface-colonization', op: 'surface-colonization', params: organic(faces, 3600) }
		],
		edges: [
			...readSubsurfaceStructureEdges(edge),
			...[
				'root-down',
				'reach-for-light',
				'forage-network',
				'branching-vegetation',
				'digest-and-fruit'
			].map((id) => edge('subsurface-site', 'site', id, 'site')),
			edge('subsurface-site', 'passports', 'volume-passport', 'passports'),
			edge('root-down', 'obstacles', 'branching-vegetation', 'obstacles'),
			...['passports', 'ledger', 'modules'].map((port) =>
				edge('volume-passport', port, 'digest-and-fruit', port)
			)
		],
		outputs: {
			site: output('digest-and-fruit', 'site'),
			foundations: output('subsurface-site', 'parts'),
			history: output('volume-passport', 'history'),
			modules: output('digest-and-fruit', 'modules'),
			passports: output('digest-and-fruit', 'passports'),
			ledger: output('digest-and-fruit', 'ledger'),
			cores: output('root-down', 'cores'),
			cells: output('divide-tissue', 'cells'),
			sprouts: output('sprout-spiral', 'sprouts'),
			shoots: output('reach-for-light', 'shoots'),
			links: output('forage-network', 'links'),
			plants: output('branching-vegetation', 'plants'),
			roots: output('branching-vegetation', 'roots'),
			colonies: output('surface-colonization', 'colonies')
		}
	};
}
