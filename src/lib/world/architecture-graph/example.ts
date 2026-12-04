import { readModuleBodies } from '../../domain/module-body';
import type { PlanInput } from '../architecture-site';
import {
	architectureGraph,
	createArchitecturePipelineDoc,
	evaluateArchitectureGraph,
	type AddressSpaceParameters
} from './index';

export const plan: PlanInput = {
	kind: 'carrier',
	grid: {
		variant: 'square',
		seed: 1,
		parameters: { cellSize: 5 },
		site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
		heightAt: () => 0
	},
	levels: 2
};

export const addressSpace: AddressSpaceParameters = {
	lattice: 'box',
	sizing: { datumZ: 0, levelHeightM: 3 }
};

export function example() {
	return architectureGraph.get('address-space')?.run(plan, addressSpace);
}

export function connectionExample() {
	const built = example();
	if (!built?.ok) throw new Error('Expected the fixed site');
	const { value } = built;
	const site = { ...value, rights: [] };
	const ground = value.space.cells[0];
	const upper = value.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === ground.planCells[0]
	);
	if (!upper) throw new Error('Expected upper cell');
	const occupancy = new Map([
		[ground.id, 'm1'],
		[upper.id, 'm2']
	]);
	const bodies = readModuleBodies(site, occupancy);
	return { site, occupancy, bodies };
}

export function pipelineExample() {
	const { occupancy } = connectionExample();
	const doc = createArchitecturePipelineDoc({ addressSpace, suggestions: true, system: 'stack' });
	const options = {
		inputs: {
			plan: { revision: 'fixed-plan', value: plan },
			occupancy: { revision: 'fixed-occupancy', value: occupancy },
			placed: { revision: 'empty-placements', value: [] }
		}
	};
	return { doc, options, evaluation: evaluateArchitectureGraph(doc, options) };
}
