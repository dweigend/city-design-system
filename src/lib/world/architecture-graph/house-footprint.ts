import { randomHouse } from '../../../config/architecture-growth';
import { readVertexMean } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { Random } from '../../core/random';
import type { CellRef } from '../../domain/address-space';
import { moduleOccupancy } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';

type Column = ArchitectureSite['columns'][number];

/** Picks from the columns nearest the site center. Stable ties follow plan order. */
export function drawAnchor(site: ArchitectureSite, random: Random): Column {
	const columns = site.columns.map((column) => {
		const [x, y] = readVertexMean(column.corners.map(({ position }) => position));
		return { column, x, y };
	});
	const [cx, cy] = readVertexMean(columns.map(({ x, y }) => [x, y]));
	const pool = columns
		.toSorted((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
		.slice(0, randomHouse.anchorPool);
	return required(random.sample(pool)[0], 'random house anchor').column;
}

/** The random-house/1 contract samples the frontier in first-seen neighbor insertion order (PD-7). */
function readWingColumns(site: ArchitectureSite, anchor: Column, count: number, random: Random) {
	const byId = new Map(site.columns.map((column) => [column.planCellId, column]));
	const taken = new Set([anchor.planCellId]);
	const frontier = new Set<string>();
	const columns = [anchor];
	for (const { neighbors } of columns) {
		if (columns.length >= count) break;
		for (const next of neighbors) if (next !== null && !taken.has(next)) frontier.add(next);
		const [choice] = random.sample([...frontier]);
		if (choice === undefined) break;
		frontier.delete(choice);
		taken.add(choice);
		columns.push(required(byId.get(choice), 'random house wing'));
	}
	return columns;
}

/** Grows the footprint along plan edges in draw order. Each wing fills from grade upward.
 * Draws the frontier choices first, then one height per wing after the full-height anchor. */
export function drawFootprint(
	site: ArchitectureSite,
	anchor: Column,
	columns: number,
	storeys: number,
	random: Random
) {
	const planned = new Map<CellRef, string>();
	const heights = new Map(
		readWingColumns(site, anchor, columns, random).map(({ planCellId }, index) => [
			planCellId,
			index === 0 || storeys === 1
				? storeys
				: random.number({
						min: /* Exact arithmetic: every occupied wing has a ground storey. */ 1,
						max: storeys,
						integer: true
					})
		])
	);
	const names = new Map([...heights.keys()].map((id, index) => [id, `m${index + 1}`]));
	for (const { id, planCellId, level } of site.lattice.cells) {
		const height = heights.get(planCellId);
		if (height === undefined || level < 0 || level >= height) continue;
		const owner = required(names.get(planCellId), 'random house owner');
		for (const cell of site.space.bayCells(id)) planned.set(cell.id, owner);
	}
	return moduleOccupancy.applyOccupancy({ ...site, rights: site.rights ?? [] }, planned);
}
