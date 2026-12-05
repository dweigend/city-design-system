import { examplePreset } from '../../../config/module-study';
import { readBayCells, readLoopCenter, type CellRef } from '../../../lib/domain/address-space';
import { gangway, type ConnectionSpec } from '../../../lib/domain/module-connection';
import {
	moduleOccupancy,
	readModuleBodies,
	readPortRef,
	type ModuleBody,
	type Occupancy
} from '../../../lib/domain/module-body';
import { readStudyConnections } from './study-connections';
import type { Site } from './study-site';

/** What the designer has built: the occupancy, the connections placed directly and the module
 * counter that names the next new body. */
export type StudyState = Readonly<{
	occupancy: Occupancy;
	placed: readonly ConnectionSpec[];
	counter: number;
}>;

/** Reads paired cells from the shared parcel edge, using edge geometry only to order the preset. */
function seamCells(site: Site, parcel: string) {
	return site.columns
		.flatMap(({ planCellId, corners, neighbors }) => {
			const own = site.parcelsByPlanCell.get(planCellId);
			if (!own?.includes(parcel)) return [];
			return neighbors.flatMap((next, i) => {
				if (next === null || site.parcelsByPlanCell.get(next)?.includes(parcel)) return [];
				const depth = Math.min(
					corners[i].position[1],
					corners[(i + 1) % corners.length].position[1]
				);
				return [{ plan: planCellId, depth }];
			});
		})
		.sort((a, b) => a.depth - b.depth)
		.map(({ plan }) => plan);
}

function occupyBay(
	site: Site,
	occupancy: Map<CellRef, string>,
	plan: string,
	level: number,
	module: string
) {
	for (const { id } of readBayCells(site.space, `${plan}/level/${level}`))
		occupancy.set(id, module);
}

function carrierExample(site: Site, occupancy: Map<CellRef, string>) {
	const ordered = site.columns.toSorted(
		(a, b) =>
			Math.hypot(...readLoopCenter(a.corners.map(({ position }) => position))) -
			Math.hypot(...readLoopCenter(b.corners.map(({ position }) => position)))
	);
	const start = ordered[0];
	const next = start.neighbors.find((id) => id !== null);
	for (const level of [0, 1, 2]) occupyBay(site, occupancy, start.planCellId, level, 'm1');
	if (next) occupyBay(site, occupancy, next, 0, 'm2');
}

function nestedExample(site: Site, occupancy: Map<CellRef, string>) {
	const byId = new Map(site.columns.map((column) => [column.planCellId, column]));
	for (const { planCellId: a, neighbors } of site.columns) {
		const parcel = site.parcelsByPlanCell.get(a)?.[0];
		const b = neighbors.find((id) => id !== null && site.parcelsByPlanCell.get(id)?.[0] !== parcel);
		if (!b) continue;
		occupyBay(site, occupancy, a, 0, 'm1');
		occupyBay(site, occupancy, b, 0, 'm2');
		for (const level of [1, 2]) {
			occupyBay(site, occupancy, a, level, 'm3');
			occupyBay(site, occupancy, b, level, 'm3');
		}
		const hanging = neighbors.find(
			(id) => id !== null && site.parcelsByPlanCell.get(id)?.[0] === parcel
		);
		if (hanging) occupyBay(site, occupancy, hanging, 1, 'm4');
		const tower = byId
			.get(b)
			?.neighbors.find(
				(id) => id !== null && id !== a && site.parcelsByPlanCell.get(id)?.[0] !== parcel
			);
		if (tower) for (const level of [0, 1]) occupyBay(site, occupancy, tower, level, 'm5');
		return;
	}
	carrierExample(site, occupancy);
}

/** Places the preset within the site’s building rights and fits a gangway where possible. */
export function createExample(site: Site): StudyState {
	return readStudyPreset(site).state;
}

/** Reuses the bodies read for initial placement when the preset runs on its own site. */
export function readStudyPreset(site: Site): { state: StudyState; bodies?: readonly ModuleBody[] } {
	const occupancy = new Map<CellRef, string>();
	if (site.kind === 'carrier') carrierExample(site, occupancy);
	else if (site.kind === 'nested') nestedExample(site, occupancy);
	else {
		const [west, east] = site.parcels.map(({ id }) => seamCells(site, id));
		for (const [index, { seam, side, storeys }] of Object.values(examplePreset).entries()) {
			const plans =
				side === 'both' ? [west[seam], east[seam]] : [side === 'west' ? west[seam] : east[seam]];
			for (const plan of plans)
				for (const storey of storeys)
					if (plan) occupyBay(site, occupancy, plan, storey, `m${index + 1}`);
		}
	}
	const connected = moduleOccupancy.applyOccupancy(site, occupancy);
	if (site.kind === 'carrier') return { state: { ...connected, placed: [] } };
	const bodies = readModuleBodies(site, connected.occupancy);
	const placed = placeExampleGangway(site, connected.occupancy, bodies);
	return { state: { ...connected, placed }, bodies };
}

/** The first pair of span and tower ports a gangway fits. */
function placeExampleGangway(
	site: Site,
	occupancy: Occupancy,
	bodies: readonly ModuleBody[]
): readonly ConnectionSpec[] {
	const ids = Object.keys(examplePreset);
	const span = `m${ids.indexOf('span') + 1}`;
	const tower = `m${ids.indexOf('tower') + 1}`;
	const connectionSite = { site, occupancy, bodies };
	const from = bodies.find(({ id }) => id === span);
	const to = bodies.find(({ id }) => id === tower);
	if (!from || !to) return [];
	const byStart = Map.groupBy(gangway.pairs({ ...connectionSite, bodies: [from, to] }), ([a]) => a);
	for (const a of from.ports) {
		for (const [, b] of byStart.get(a) ?? []) {
			if (b.owner !== tower) continue;
			const { placement } = readStudyConnections({
				site: connectionSite,
				placed: [],
				ends: [readPortRef(a), readPortRef(b)]
			});
			if (placement?.kind === 'gangway') return [placement];
		}
	}
	return [];
}
