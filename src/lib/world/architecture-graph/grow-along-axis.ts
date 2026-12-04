import { growthStepRange } from '../../../config/architecture-growth';
import type { Op } from '../../core/dataflow';
import { readVertexMean } from '../../core/geometry';
import type { AddressSpace, CellRef } from '../../domain/address-space';
import { moduleOccupancy, type Occupancy } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import { splitDisconnectedOwners } from './growth-components';

export { growthStepRange };

/** Growth advances the core by one storey per step. Branches start later and stop earlier. */
export type GrowthParameters = Readonly<{
	steps: number;
	branchStoreys: number;
	/** Optional plan-column ID for the core. Defaults to the column nearest the plan center. */
	anchor?: string;
}>;

/** Explicit changes of owner or removals, keyed by their original cell address. */
export type OccupancyEdits = ReadonlyMap<CellRef, string | null>;

/** Copies the in-range base fills and applies explicit edits without relabeling any cells. */
export function readEditedOccupancy(
	space: AddressSpace,
	base: Occupancy,
	edits?: OccupancyEdits
): Occupancy {
	const result = new Map<CellRef, string>();
	for (const [cell, module] of base) if (space.cell(cell)) result.set(cell, module);
	for (const [cell, module] of edits ?? []) {
		if (!space.cell(cell)) continue;
		if (module === null) result.delete(cell);
		else result.set(cell, module);
	}
	return result;
}

type GrowthInput = Readonly<{
	site: ArchitectureSite;
	occupancy: Occupancy;
	edits?: OccupancyEdits;
}>;

function readCore({ columns }: ArchitectureSite) {
	const center = readVertexMean(
		columns.flatMap(({ corners }) => corners.map(({ position }) => position))
	);
	let core = columns[0];
	let nearest = Infinity;
	for (const column of columns) {
		const [x, y] = readVertexMean(column.corners.map(({ position }) => position));
		const distance = Math.hypot(x - center[0], y - center[1]);
		if (distance >= nearest) continue;
		core = column;
		nearest = distance;
	}
	return core;
}

function readGrowth(
	site: ArchitectureSite,
	core: ArchitectureSite['columns'][number],
	{ steps, branchStoreys }: GrowthParameters
) {
	const heights = new Map<string, number>([[core.planCellId, steps]]);
	for (const neighbor of new Set(core.neighbors)) {
		if (neighbor === null) continue;
		const rank = heights.size;
		heights.set(neighbor, Math.min(steps - rank, branchStoreys - rank + 1));
	}
	const planned = new Map<CellRef, string>();
	for (const { id, planCellId, level } of site.lattice.cells) {
		const height = heights.get(planCellId);
		if (height === undefined || level < 0 || level >= height) continue;
		for (const cell of site.space.bayCells(id)) planned.set(cell.id, `growth/${planCellId}`);
	}
	return moduleOccupancy.applyOccupancy({ ...site, rights: site.rights ?? [] }, planned).occupancy;
}

function validGrowth(parameters: GrowthParameters) {
	return (
		parameters &&
		Number.isSafeInteger(parameters.steps) &&
		parameters.steps >= growthStepRange.min &&
		parameters.steps <= growthStepRange.max &&
		Number.isSafeInteger(parameters.branchStoreys) &&
		parameters.branchStoreys >= 0
	);
}

/** Grows whole addressed bays from the ground, keeping the input fills and applying optional
 * explicit edits last. Zero steps keeps the in-range input cells. If an overlay divides a
 * body, its first surviving seed component keeps the original owner. Other components get
 * address-derived IDs. Steps must be in growthStepRange and branch height must be a nonnegative
 * whole storey count. The available bays bound the detached result.
 * Center ties follow plan order. Branches follow the core ring's edge order and the
 * generated fills follow bay order. Growth consumes no random draws. */
export const growAlongAxisOp = Object.freeze({
	id: 'grow-along-axis' as const,
	ports: { inputs: ['site', 'occupancy', 'edits'], outputs: ['occupancy'] },
	version: '2',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'edits', kind: 'occupancy-edits', optional: true }
		],
		outputs: [{ name: 'occupancy', kind: 'occupancy' }]
	},
	run: ({ site, occupancy, edits }, parameters) => {
		if (!validGrowth(parameters))
			return {
				ok: false,
				code: 'invalid-growth',
				message: `Growth needs ${growthStepRange.min}–${growthStepRange.max} whole steps and nonnegative whole branch storeys`
			};
		const { steps, anchor } = parameters;
		const core =
			anchor === undefined
				? readCore(site)
				: site.columns.find(({ planCellId }) => planCellId === anchor);
		if (!core)
			return {
				ok: false,
				code: 'invalid-growth',
				message: 'Expected a plan column for the growth core'
			};
		const grown = steps ? readGrowth(site, core, parameters) : [];
		const result = new Map<CellRef, string>();
		for (const [cell, module] of grown)
			result.set(cell, module.startsWith('growth/') ? module : `growth-split/${module}`);
		for (const [cell, module] of occupancy) result.set(cell, module);
		const filled = readEditedOccupancy(site.space, result, edits);
		return { ok: true, value: splitDisconnectedOwners(site.space, filled, occupancy) };
	}
} satisfies Op<GrowthInput, Occupancy, GrowthParameters, 'invalid-growth'>);
