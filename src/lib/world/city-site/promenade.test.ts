import { expect, test } from 'bun:test';
import { laneSettings } from '../../../config/lanes';
import { planEdges, type DryPlanEdge, type TerrainGrid } from '../../domain/terrain-grid';
import { shoreDetours } from './promenade';

const grid: TerrainGrid = {
	vertices: [
		{ id: 'a', position: [-20, 0, 0] },
		{ id: 'b', position: [0, 0, 0] },
		{ id: 'c', position: [60, 0, 0] },
		{ id: 'd', position: [80, 0, 0] },
		{ id: 'e', position: [80, 80, 0] },
		{ id: 'f', position: [-20, 80, 0] }
	],
	cells: [{ id: 'cell', vertexIds: ['a', 'b', 'c', 'd', 'e', 'f'], neighbors: [] }],
	identity: { variant: 'square', scope: 'shore-gap' },
	boundary: []
};
const edges: DryPlanEdge[] = planEdges(grid).map((edge) => ({
	...edge,
	provenance: { kind: 'plan', planEdgeId: edge.id, t0: 0, t1: 1, forward: true },
	bank: edge.id === 'a|b' || edge.id === 'c|d'
}));

test('closes a shore gap whose whole sampled route stays within reach', () => {
	expect(
		shoreDetours(grid, edges, () => ({
			height: 0,
			waterKind: null,
			waterClearance: laneSettings.promenadeReachM
		}))
	).toContain('b|c');
});

for (const x of [0, 15, 30, 60]) {
	test(`rejects a promenade detour with excess clearance near x=${x}`, () => {
		expect(
			shoreDetours(grid, edges, (probeX) => ({
				height: 0,
				waterKind: null,
				waterClearance: laneSettings.promenadeReachM + 5 - Math.abs(probeX - x)
			}))
		).toEqual(new Set());
	});
}
