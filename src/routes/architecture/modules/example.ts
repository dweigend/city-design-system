import { defaults, examplePreset } from '../../../config/module-study';
import type { CellRef } from './address';
import { placeConnection, type ConnectionSpec } from './connections';
import { readModuleBodies, toRef } from './modules';
import { readFirstCounter, type Occupancy } from './occupancy';
import type { Site } from './site';

/** What the designer has built: the occupancy, the connections placed directly and the module
 * counter that names the next new body. */
export type StudyState = Readonly<{
	occupancy: Occupancy;
	placed: readonly ConnectionSpec[];
	counter: number;
}>;

/** Plan cells along the shared seam on one side, ordered from the street. Plan corners are
 * keyed by their rounded position, so the seam is read from the keys. */
function seamCells(site: Site, parcel: string) {
	const seamX = defaults.parcelWidthM;
	const plans = new Map(site.lattice.cells.map((bay) => [bay.planCellId, bay.planCorners]));
	const points = (corners: readonly string[]) => corners.map((key) => key.split(',').map(Number));
	return [...plans]
		.filter(([plan]) => site.parcelOf(`${plan}/level/0`) === parcel)
		.filter(
			([, corners]) =>
				points(corners).filter(([x]) => Math.abs(x - seamX) <= defaults.levelToleranceM).length > 1
		)
		.map(([plan, corners]) => ({
			plan,
			depth: Math.min(...points(corners).map(([, y]) => y))
		}))
		.sort((a, b) => a.depth - b.depth)
		.map(({ plan }) => plan);
}

/** The fixed example on any plan grid and lattice: a base on each parcel, one body spanning the
 * seam over two storeys of both parcels, a body beside it with nothing below and a tower; plus
 * one gangway placed directly between the spanning body and the tower. */
export function createExample(site: Site): StudyState {
	const [west, east] = site.parcels.map(({ id }) => seamCells(site, id));
	const bays = new Set(site.space.cells);
	const occupancy = new Map<CellRef, string>();
	for (const [index, { seam, side, storeys }] of Object.values(examplePreset).entries()) {
		const plans =
			side === 'both' ? [west[seam], east[seam]] : [side === 'west' ? west[seam] : east[seam]];
		for (const plan of plans)
			for (const storey of storeys) {
				const cell = `${plan}/level/${storey}`;
				if (bays.has(cell)) occupancy.set(cell, `m${index + 1}`);
			}
	}
	return {
		occupancy,
		placed: placeExampleGangway(site, occupancy),
		counter: readFirstCounter(occupancy)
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
