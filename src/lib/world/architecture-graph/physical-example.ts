import { encodeKey } from '../../core/ref';
import type { BodyExtensionNode } from './index';
import { createArchitecturePipelineDoc, readArchitectureGraph } from './index';
import { addressSpace, plan } from './example';

const version = 'body-model/1';
const side = (index: number) => encodeKey(['side', String(index)]);

export const physicalNodes = [
	{
		id: 'core',
		op: 'body-free',
		params: {
			version,
			body: 'core',
			frame: 'world',
			originM: [-8, -8, 0],
			sizeM: [3, 3, 6],
			bearing: 'ground'
		}
	},
	{
		id: 'passage',
		op: 'body-hollow',
		params: {
			version,
			body: 'core',
			kind: 'passage',
			cut: {
				mode: 'pierce',
				face: side(0),
				exit: side(2),
				rimM: [
					[-7.5, -8, 1],
					[-5.5, -8, 1],
					[-6.5, -8, 2]
				]
			}
		}
	},
	{
		id: 'towers',
		op: 'body-polar',
		params: {
			version,
			parent: 'world',
			radiusM: 1,
			startRad: 0,
			stepRad: Math.PI / 2,
			twistRad: 0.2,
			members: [
				{ frame: 'west', pivotM: [5, 0, 0] },
				{ frame: 'east', pivotM: [7, 6, 0] }
			]
		}
	},
	{
		id: 'arm',
		op: 'body-free',
		params: {
			version,
			body: 'arm',
			frame: 'world',
			originM: [-5, -8, 3],
			sizeM: [4, 3, 1],
			bearing: 'attached'
		}
	},
	{
		id: 'project',
		op: 'body-cantilever',
		params: {
			version,
			seat: { module: 'arm', socket: side(3) },
			bearing: { module: 'core', socket: side(1) },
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
			originM: [-4, -7, 0.5],
			sizeM: [2, 1, 1],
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
		id: 'fold',
		op: 'body-ribbon',
		params: {
			version,
			body: 'fold',
			frame: 'west',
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
		id: 'rotated',
		op: 'body-free',
		params: {
			version,
			body: 'rotated',
			frame: 'east',
			originM: [6, 5, 0],
			sizeM: [2, 2, 2],
			bearing: 'ground'
		}
	}
] as const satisfies readonly BodyExtensionNode[];

// A carrier-wide grant is explicit even where the plan grid crosses multiple bays.
export const physicalPlan = {
	...plan,
	parcelsByPlanCell: new Map(plan.grid.cells.map(({ id }) => [id, ['fixture']]))
};

export function physicalGraphExample(bodyOperations: readonly BodyExtensionNode[] = physicalNodes) {
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		bodyOperations,
		system: 'stack',
		suggestions: false
	});
	const options = {
		seed: 7,
		inputs: {
			plan: { value: physicalPlan, revision: 'physical-plan/1' },
			occupancy: { value: new Map(), revision: 'physical-empty/1' },
			placed: { value: [], revision: 'physical-empty/1' }
		}
	};
	return { doc, options, evaluation: readArchitectureGraph(doc, options) };
}
