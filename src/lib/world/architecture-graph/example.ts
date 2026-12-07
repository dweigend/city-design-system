import { readVertexMean } from '../../core/geometry';
import { readBayCells } from '../../domain/address-space';
import type { ModuleBody } from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import type { ArchitectureSite, PlanInput } from '../architecture-site';
import {
	architectureGraph,
	createArchitecturePipelineDoc,
	createOccupiedSite,
	readArchitectureGraph,
	type AddressSpaceParameters,
	type CoreDockParameters,
	type HeightBandsParameters,
	type ExternalStairParameters,
	type StairStop
} from './index';

export const plan = {
	kind: 'carrier',
	grid: TerrainGrid.create({
		variant: 'square',
		seed: 1,
		parameters: { cellSize: 5 },
		site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
		heightAt: () => 0
	}),
	levels: 2
} satisfies PlanInput;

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
	const ground = value.space.cells[0];
	const upper = value.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === ground.planCells[0]
	);
	if (!upper) throw new Error('Expected upper cell');
	const occupancy = new Map([
		[ground.id, 'm1'],
		[upper.id, 'm2']
	]);
	return createOccupiedSite({ site: value, occupancy }).structureSite;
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
	return { doc, options, evaluation: readArchitectureGraph(doc, options) };
}

const stairPlan: PlanInput = {
	kind: 'carrier',
	grid: TerrainGrid.create({
		variant: 'square',
		seed: 1,
		parameters: { cellSize: 5 },
		site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
		heightAt: () => 0
	}),
	levels: 3
};

/** A side port of the front row: the plan column whose center lies at `x`, its storey and the
 * plan direction its face looks to. */
function stairStop(
	site: ArchitectureSite,
	bodies: readonly ModuleBody[],
	[x, level, dx, dy]: readonly [number, number, number, number]
): StairStop {
	const column = site.columns.find(({ corners }) => {
		const [cx, cy] = readVertexMean(corners.map(({ position }) => position));
		return Math.abs(cx - x) < 1 && Math.abs(cy + 2.5) < 1;
	});
	if (!column) throw new Error(`Expected a front column at ${x}`);
	const cells = new Set(
		readBayCells(site.space, `${column.planCellId}/level/${level}`).map(({ id }) => id)
	);
	const port = bodies
		.flatMap(({ ports }) => ports)
		.find(
			({ role, frame: { normal } }) =>
				role.cell !== null && cells.has(role.cell) && normal[0] * dx + normal[1] * dy > 0.99
		);
	if (!port) throw new Error(`Expected a side port at ${x}/${level}`);
	return { module: port.owner, socket: port.socket };
}

/** A two-storey row of four bays, 20 m by 5 m, with an external stair node between bearing and
 * gravity. `straight` climbs the front from the ground to the first floor of the last bay on a
 * plinth with a rail; `corner` falls from the first floor of the first bay along the front and
 * around the east corner, hung on the facade by brackets. */
export function externalStairExample(figure: 'straight' | 'corner' = 'straight') {
	const built = architectureGraph.get('address-space')?.run(stairPlan, addressSpace);
	if (!built?.ok) throw new Error('Expected the fixed stair site');
	const site = built.value;
	const occupancy = new Map<string, string>();
	for (const column of site.columns.filter(({ corners }) => {
		const [, y] = readVertexMean(corners.map(({ position }) => position));
		return Math.abs(y) < 5;
	}))
		for (const level of [0, 1])
			for (const { id } of readBayCells(site.space, `${column.planCellId}/level/${level}`))
				occupancy.set(id, 'row');
	const { structureSite } = createOccupiedSite({ site, occupancy });
	const at = (stop: readonly [number, number, number, number]) =>
		stairStop(site, structureSite.bodies, stop);
	const stair: ExternalStairParameters =
		figure === 'straight'
			? {
					id: 'stair',
					figure: 'straight',
					stops: [at([-7.5, 0, 0, -1]), at([7.5, 1, 0, -1])],
					plinth: true,
					rail: true
				}
			: {
					id: 'stair',
					figure: 'zigzag',
					stops: [at([-7.5, 1, 0, -1]), at([7.5, 0, 1, 0])]
				};
	const doc = createArchitecturePipelineDoc({
		addressSpace,
		suggestions: false,
		system: 'stack',
		stair
	});
	const options = {
		inputs: {
			plan: { revision: 'stair-plan', value: stairPlan },
			occupancy: { revision: 'stair-row', value: occupancy },
			placed: { revision: 'empty-placements', value: [] }
		}
	};
	return { doc, options, stair, evaluation: readArchitectureGraph(doc, options) };
}

/** Fixed site for three staggered bands and two differently oriented core docks. */
export function verticalMassingExample(kind: 'height-bands' | 'core-dock') {
	const fixedPlan = {
		...plan,
		levels: 5,
		parcelsByPlanCell: new Map(plan.grid.cells.map(({ id }) => [id, ['fixture-holding']]))
	};
	const params = { ...addressSpace, storeys: 5 };
	const addressed = architectureGraph.get('address-space')?.run(fixedPlan, params);
	if (!addressed?.ok) throw new Error('Expected the fixed massing site');
	const { value: site } = addressed;
	const columnAt = (x: number, y: number) => {
		const column = site.columns.find(({ corners }) => {
			const [cx, cy] = readVertexMean(corners.map(({ position }) => position));
			return cx === x && cy === y;
		});
		if (!column) throw new Error(`Expected column at ${x},${y}`);
		return column.planCellId;
	};
	const center = columnAt(2.5, 2.5);
	const east = columnAt(7.5, 2.5);
	const north = columnAt(2.5, 7.5);
	const heightBands: HeightBandsParameters = {
		bands: [
			{ id: 'plinth', storeys: 1, columns: [center, east] },
			{ id: 'middle', storeys: 2, columns: [center, north] },
			{ id: 'crown', storeys: 2, columns: [center] }
		]
	};
	const coreDock: CoreDockParameters = {
		id: 'core',
		column: center,
		storeys: 5,
		docks: [
			{ id: 'slab', level: 1, direction: '+x', columns: [east], storeys: 1 },
			{ id: 'box', level: 3, direction: '+y', columns: [north], storeys: 2 }
		]
	};
	const doc = createArchitecturePipelineDoc({
		addressSpace: params,
		suggestions: false,
		system: 'stack',
		...(kind === 'height-bands' ? { heightBands } : { coreDock })
	});
	const options = {
		inputs: {
			plan: { revision: 'fixed-vertical-plan', value: fixedPlan },
			occupancy: { revision: 'empty-occupancy', value: new Map<string, string>() },
			placed: { revision: 'empty-placements', value: [] }
		}
	};
	return {
		site,
		doc,
		options,
		heightBands,
		coreDock,
		evaluation: readArchitectureGraph(doc, options)
	};
}
