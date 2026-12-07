import { TerrainGrid } from '../../domain/terrain-grid';
import type { BodyExtensionNode } from '../architecture-graph';

const grid = TerrainGrid.create({
	variant: 'square',
	seed: 1,
	parameters: { cellSize: 5 },
	site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
	heightAt: () => 0
});
export const plan = {
	kind: 'carrier',
	grid,
	levels: 2,
	parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, ['fixture']]))
} as const;
const version = 'body-model/1';
const raise = 1;
export function nodes(seed: number) {
	const radiusM = 0.75 + seed * 0.05;
	return [
		{
			id: 'frames',
			op: 'body-polar',
			params: {
				version,
				parent: 'world',
				radiusM,
				startRad: 0,
				stepRad: Math.PI / 2,
				members: [
					{ frame: 'a', pivotM: [2, 0, 0] },
					{ frame: 'b', pivotM: [0, 0, 0] }
				]
			}
		},
		{
			id: 'base',
			op: 'body-free',
			params: {
				version,
				body: 'base',
				frame: 'world',
				originM: [-8, -8, 0],
				sizeM: [4, 4, 6],
				bearing: 'ground'
			}
		},
		{
			id: 'shaft',
			op: 'body-hollow',
			params: {
				version,
				body: 'base',
				kind: 'shaft',
				cut: {
					face: 'top',
					exit: 'base',
					mode: 'pierce',
					rimM: [
						[-7, -7, 6],
						[-5, -7, 6],
						[-6, -6, 6]
					],
					marginM: 0.5
				}
			}
		},
		{
			id: 'arm',
			op: 'body-free',
			params: {
				version,
				body: 'arm',
				frame: 'world',
				originM: [-4, -8, 3],
				sizeM: [5, 4, 1],
				bearing: 'attached'
			}
		},
		{
			id: 'project',
			op: 'body-cantilever',
			params: {
				version,
				seat: { module: 'arm', socket: '["side","3"]' },
				bearing: { module: 'base', socket: '["side","1"]' },
				axis: [1, 0]
			}
		},
		{
			id: 'pod',
			op: 'body-free',
			params: {
				version,
				body: 'pod',
				frame: 'world',
				originM: [-2, -7, raise],
				sizeM: [2, 2, 1],
				bearing: 'attached'
			}
		},
		{
			id: 'hang',
			op: 'body-suspend',
			params: {
				version,
				seat: { module: 'pod', socket: 'top' },
				bearing: { module: 'arm', socket: 'base' }
			}
		},
		{
			id: 'ribbon',
			op: 'body-ribbon',
			params: {
				version,
				body: 'fold',
				frame: 'a',
				pathM: [
					[2, 0.25],
					[4, 0.25],
					[6, 1.25],
					[6, 4],
					[8, 5]
				],
				uses: ['floor', 'ramp', 'wall', 'roof'],
				widthM: 2,
				thicknessM: 0.5,
				bearing: 'ground'
			}
		},
		{
			id: 'small',
			op: 'body-free',
			params: {
				version,
				body: 'small',
				frame: 'b',
				originM: [6, -8, 0],
				sizeM: [2, 2, 2],
				bearing: 'ground'
			}
		}
	] as const satisfies readonly BodyExtensionNode[];
}
