import { defaults } from '../../../config/city-volume-projection';
import { distance, readVertexMean } from '../../core/geometry';
import type { CityColumn } from '../../domain/city-volume';
import type { ParcelPlan } from '../../domain/parcels';
import { citySiteParams, type CityGrid } from '../../world/city-site';

const { cityExactHoldingCap } = defaults;

/** Selects complete blocks around the tallest part of the full-size City. Other columns are
 * projected at district scale. The topology used for matching stays outside this view policy. */
export function readCityStockWindow(
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: readonly CityColumn[]
) {
	if (layout.citySize < citySiteParams.citySize.max || !columns.length)
		return { blocks: holdings.blocks, coarse: [] };
	const tallest = columns.reduce((a, b) => (a.levels >= b.levels ? a : b));
	const center = readVertexMean(tallest.corners.map(({ position }) => position));
	const distanceTo = (block: (typeof holdings.blocks)[number]) =>
		distance(readVertexMean(block.outline), center);
	const ordered = holdings.blocks
		.map((block) => ({ block, distance: distanceTo(block) }))
		.sort(
			(a, b) =>
				a.distance - b.distance || (a.block.id < b.block.id ? -1 : Number(a.block.id > b.block.id))
		);
	const counts = Map.groupBy(holdings.parcels, ({ blockId }) => blockId);
	const selected = new Set<string>();
	let remaining = cityExactHoldingCap;
	for (const { block } of ordered) {
		const count = counts.get(block.id)?.length ?? 0;
		if (count <= 0 || count > remaining) continue;
		selected.add(block.id);
		remaining -= count;
		if (remaining === 0) break;
	}
	const blocks = holdings.blocks.filter(({ id }) => selected.has(id));
	const detailed = new Set(blocks.flatMap(({ memberCellIds }) => memberCellIds));
	const coarse = columns
		.filter(({ planCellId }) => !detailed.has(planCellId))
		.map((column) => ({
			...column,
			neighbors: column.neighbors.map((id) => (id !== null && detailed.has(id) ? null : id))
		}));
	return { blocks, coarse };
}
