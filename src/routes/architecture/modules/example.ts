import { examplePreset } from '../../../config/module-study';
import { readBayCells, readLoopCenter, type CellRef } from '../../../lib/domain/address-space';
import { placeConnection, type ConnectionSpec } from './connections';
import { readModuleBodies, toRef } from './modules';
import {
	readFirstCounter,
	rightsPermit,
	splitDisconnectedModules,
	type Occupancy
} from './occupancy';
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

/** Keeps permitted fills and separates a preset body when its parcel rights do not overlap. */
function applyBuildingRights(site: Site, planned: Occupancy) {
	const permitted = new Map<CellRef, string>();
	let next = readFirstCounter(planned);
	for (const [module, fills] of Map.groupBy(planned, ([, id]) => id)) {
		const groups = [{ id: module, parcels: new Set<string>() }];
		for (const [cell] of fills) {
			const parcels = new Set(site.space.cell(cell)?.parcels);
			if (!rightsPermit(site, parcels)) continue;
			let group = groups.find((candidate) =>
				rightsPermit(site, new Set([...candidate.parcels, ...parcels]))
			);
			if (!group) {
				group = { id: `m${next++}`, parcels: new Set<string>() };
				groups.push(group);
			}
			for (const parcel of parcels) group.parcels.add(parcel);
			permitted.set(cell, group.id);
		}
	}
	return splitDisconnectedModules(site, permitted, next);
}

/** Places the preset within the site’s building rights and fits a gangway where possible. */
export function createExample(site: Site): StudyState {
	const occupancy = new Map<CellRef, string>();
	if (site.kind === 'carrier') carrierExample(site, occupancy);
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
	const connected = applyBuildingRights(site, occupancy);
	return {
		...connected,
		placed: site.kind === 'subgrid' ? placeExampleGangway(site, connected.occupancy) : []
	};
}

/** The first pair of span and tower ports a gangway fits. */
function placeExampleGangway(site: Site, occupancy: Occupancy): readonly ConnectionSpec[] {
	const ids = Object.keys(examplePreset);
	const span = `m${ids.indexOf('span') + 1}`;
	const tower = `m${ids.indexOf('tower') + 1}`;
	const bodies = readModuleBodies(site, occupancy);
	const portsOf = (id: string) => bodies.find((body) => body.id === id)?.ports ?? [];
	for (const a of portsOf(span))
		for (const b of portsOf(tower)) {
			const placed = placeConnection({ site, occupancy, bodies }, toRef(a), toRef(b));
			if (placed?.kind === 'gangway') return [placed];
		}
	return [];
}
