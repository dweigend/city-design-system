import { towerForm } from '../../../config/architecture-growth';
import { measurePolygon, readVertexMean, type Vec2 } from '../../core/geometry';
import type { ArchitectureSite } from '../architecture-site';

type Column = ArchitectureSite['columns'][number];

/** Occupied level ranges `[from, to)` of one plan column and the module that owns them. */
export type ColumnSpan = Readonly<{ planCellId: string; from: number; to: number; core: boolean }>;

function columnCenter(column: Column): Vec2 {
	const [x, y] = readVertexMean(column.corners.map(({ position }) => position));
	return [x, y];
}

const columnArea = (column: Column) =>
	Math.abs(measurePolygon(column.corners.map(({ position }) => position)).area);

/** Whether one module may span both plan columns under the site's building rights. */
function sharesRights(site: ArchitectureSite, a: string, b: string) {
	const parcels = new Set([
		...(site.parcelsByPlanCell.get(a) ?? []),
		...(site.parcelsByPlanCell.get(b) ?? [])
	]);
	if (parcels.size <= 1) return true;
	return (site.rights ?? []).some((group) => [...parcels].every((id) => group.includes(id)));
}

/** Plan neighbours of a set of columns that are not in it, in member order, then edge order. */
function readRing(byId: ReadonlyMap<string, Column>, members: readonly Column[]) {
	const inside = new Set(members.map(({ planCellId }) => planCellId));
	const ring = new Map<string, Column>();
	for (const { neighbors } of members)
		for (const id of neighbors) {
			const column = id === null ? undefined : byId.get(id);
			if (column && !inside.has(id as string)) ring.set(column.planCellId, column);
		}
	return [...ring.values()];
}

function nearestTo(columns: readonly Column[], [cx, cy]: Vec2) {
	let best: Column | undefined;
	let nearest = Infinity;
	for (const column of columns) {
		const [x, y] = columnCenter(column);
		const distance = Math.hypot(x - cx, y - cy);
		if (distance >= nearest) continue;
		best = column;
		nearest = distance;
	}
	return best;
}

/** Grows the core from the anchor, one plan neighbour nearest the core centre at a time, until
 * its equivalent width (square root of the footprint area) allows the height under the
 * slenderness cap. Only bays the anchor's building rights cover join. Ties follow ring order. Returns the core and its reachable height in metres. */
function readCoreColumns(
	site: ArchitectureSite,
	byId: ReadonlyMap<string, Column>,
	anchor: Column,
	heightM: number
) {
	const core = [anchor];
	let area = columnArea(anchor);
	const neededWidth = heightM / towerForm.maxCoreSlenderness;
	while (Math.sqrt(area) < neededWidth) {
		const centre = readVertexMean(core.map(columnCenter));
		const ring = readRing(byId, core).filter(({ planCellId }) =>
			sharesRights(site, anchor.planCellId, planCellId)
		);
		const next = nearestTo(ring, [centre[0], centre[1]]);
		if (!next) break;
		core.push(next);
		area += columnArea(next);
	}
	return { core, maxHeightM: Math.sqrt(area) * towerForm.maxCoreSlenderness };
}

/** Full height for the anchor tier, then one setback per tier outward (MAT-6 stepped
 * silhouette). A single-bay core stays one tier. */
function coreSpans(core: readonly Column[], top: number): ColumnSpan[] {
	const { coreSetbackTiers: tiers, coreSetbackStoreys: step } = towerForm;
	return core.map(({ planCellId }, i) => ({
		planCellId,
		from: /* Exact arithmetic: the core stands on the ground storey. */ 0,
		to: Math.max(
			/* Exact arithmetic: every core bay stands at least one storey. */ 1,
			top - Math.floor((i * tiers) / core.length) * step
		),
		core: true
	}));
}

/** Grounded base bays around the core: rank r stands min(top − r, branch − r + 1) storeys. */
function baseSpans(ring: readonly Column[], top: number, branchStoreys: number): ColumnSpan[] {
	return ring.flatMap(({ planCellId }, i) => {
		const rank = i + /* Exact arithmetic: the first ring bay has rank one. */ 1;
		const to = Math.min(top - rank, branchStoreys - rank + /* Exact arithmetic: rank one. */ 1);
		return to > 0
			? [{ planCellId, from: /* Exact arithmetic: grounded. */ 0, to, core: false }]
			: [];
	});
}

/** One docked plate: a ring bay beside a core bay tall enough to hold it, and the next ring
 * bays it spans along. Plates belong to the core module, so only bays under its rights dock. */
function dockColumns(
	ring: readonly Column[],
	coreHeights: ReadonlyMap<string, number>,
	index: number,
	end: number
) {
	const onRing = new Set(ring.map(({ planCellId }) => planCellId));
	const holds = (column: Column) =>
		column.neighbors.some((id) => id !== null && (coreHeights.get(id) ?? 0) >= end);
	const candidates = ring.filter(holds);
	if (!candidates.length) return [];
	const stride = Math.max(1, Math.round(candidates.length * towerForm.dockTurn));
	const first = candidates[(index * stride) % candidates.length];
	const span = [first.planCellId];
	for (const id of first.neighbors) {
		if (span.length >= towerForm.dockSpanColumns) break;
		if (id !== null && onRing.has(id) && !span.includes(id)) span.push(id);
	}
	return span;
}

function dockSpans(
	ring: readonly Column[],
	coreHeights: ReadonlyMap<string, number>,
	top: number,
	branchStoreys: number
): ColumnSpan[] {
	const { dockGapStoreys, dockIntervalStoreys, dockStoreys, dockTopClearanceStoreys } = towerForm;
	const spans: ColumnSpan[] = [];
	for (let index = 0; ; index++) {
		const from = branchStoreys + dockGapStoreys + index * dockIntervalStoreys;
		const to = from + dockStoreys;
		if (to > top - dockTopClearanceStoreys) break;
		for (const planCellId of dockColumns(ring, coreHeights, index, to))
			spans.push({ planCellId, from, to, core: true });
	}
	return spans;
}

/** The tower as level spans per plan column: a core widened under the slenderness cap with
 * stepped tiers, a grounded base around it and plates docked to the core every few storeys.
 * The height is clamped to what the widest available core can carry. Consumes no random draws. */
export function planTower(
	site: ArchitectureSite,
	anchor: Column,
	steps: number,
	branchStoreys: number
): ColumnSpan[] {
	const byId = new Map(site.columns.map((column) => [column.planCellId, column]));
	const levelHeightM = site.lattice.levelHeightM;
	const { core, maxHeightM } = readCoreColumns(site, byId, anchor, steps * levelHeightM);
	const top = Math.min(steps, Math.floor(maxHeightM / levelHeightM));
	const cores = coreSpans(core, top);
	const coreHeights = new Map(cores.map(({ planCellId, to }) => [planCellId, to]));
	const ring = readRing(byId, core);
	const docking = ring.filter(({ planCellId }) =>
		sharesRights(site, anchor.planCellId, planCellId)
	);
	return [
		...cores,
		...baseSpans(ring, top, branchStoreys),
		...dockSpans(docking, coreHeights, top, branchStoreys)
	];
}
