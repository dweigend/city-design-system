import { measurePolygon, type Vec2 } from '../../core/geometry';
import { createWorldReference, encodeKey } from '../../core/ref';
import {
	readStoreyElevation,
	type CellStorey,
	type CellSpace,
	type StoreyProgram
} from '../../domain/cell-space';
import { readHouseScale } from '../../domain/house-dress';
import { clipToOutline } from '../../domain/material';
import type { SandboxPlacement } from '../../domain/sandbox-document';
import { placeParcelHouseAsset } from '../asset-registry';
import { readParcelContactEdges, type ParcelSpaceSite } from '../city-site';
import type { HouseBuild, HouseNeighborFace } from '../house';
import type { SandboxHouseRecipe } from './recipe';

type ParcelHouse = Extract<ReturnType<typeof placeParcelHouseAsset>, { status: 'placed' }>;

/** Occupied vertical interval at one fine-cell address. */
export type OccupiedCell = Readonly<{ id: string; fromStorey: number; toStorey: number }>;

/** House/1 build and the city addresses used to edit or inspect it. */
export type PlacedSandboxHouse = ParcelHouse &
	Readonly<{
		id: string;
		cells: readonly OccupiedCell[];
		programs: ReadonlyMap<string, StoreyProgram>;
		features: Readonly<{ large: boolean; corner: boolean; storeys: number }>;
	}>;

/** A fitted house or the site's garden reason. */
export type SandboxHouseResult =
	PlacedSandboxHouse | Exclude<ReturnType<typeof placeParcelHouseAsset>, ParcelHouse>;

function intersects(footprint: readonly Vec2[], quad: readonly Vec2[], toleranceM: number) {
	return measurePolygon(clipToOutline(footprint, quad)).area > toleranceM ** 2;
}

export function readOccupancy(
	space: CellSpace,
	build: HouseBuild,
	overrides: SandboxPlacement['cellOverrides'],
	toleranceM: number
): OccupiedCell[] {
	const storeysByCell = Map.groupBy(space.storeys, ({ cellId }) => cellId);
	return space.cells.flatMap(({ id, quad }) => {
		const bodies = build.geometry.bodies.filter(({ footprintM }) =>
			intersects(footprintM, quad, toleranceM)
		);
		const bands =
			storeysByCell
				.get(id)
				?.filter(({ bottomZ, topZ }) =>
					bodies.some(
						({ bounds }) =>
							bounds.min[2] < topZ - toleranceM && bounds.max[2] > bottomZ + toleranceM
					)
				) ?? [];
		const fromStorey = bands[0]?.storey ?? 0;
		const toStorey =
			overrides && Object.hasOwn(overrides, id)
				? Math.min(space.storeyCount, fromStorey + overrides[id])
				: (bands.at(-1)?.storey ?? -1) + 1;
		return toStorey > fromStorey ? [{ id, fromStorey, toStorey }] : [];
	});
}

export function resolveSandboxHouse(
	placement: SandboxPlacement,
	site: ParcelSpaceSite,
	recipe: SandboxHouseRecipe,
	toleranceM: number,
	neighbors?: readonly HouseNeighborFace[]
): SandboxHouseResult {
	const result = placeParcelHouseAsset(
		placement.assetId,
		site,
		placement.params,
		placement.seed,
		neighbors
	);
	if (result.status !== 'placed') return result;
	const { space, build, datumIndex, parcel, portal } = result;
	for (const id of Object.keys(placement.cellOverrides ?? {}))
		if (!space.cells.some((cell) => cell.id === id))
			throw new RangeError('Unknown fine cell: ' + id);
	const cells = readOccupancy(space, build, placement.cellOverrides, toleranceM);
	const program = recipe.storeyProgram?.(parcel.id, datumIndex);
	const programs = new Map<string, StoreyProgram>();
	if (program) {
		const byCell = new Map(cells.map((cell) => [cell.id, cell]));
		for (const row of space.storeys) {
			const run = byCell.get(row.cellId);
			if (!run || row.storey < run.fromStorey || row.storey >= run.toStorey) continue;
			const use = program(row.datumIndex, row.cellId);
			if (use) programs.set(row.key, use);
		}
	}
	const ring = parcel.corners.map(({ position }) => position);
	const frontage = parcel.corners.findIndex(({ id }) => id === portal.side[0]);
	const corner = readParcelContactEdges(ring, site.block.netGround).some(
		(edge) => edge !== frontage
	);
	return {
		...result,
		id: 'house/' + parcel.id,
		cells,
		programs,
		features: {
			large: readHouseScale(parcel.areaM2) === 'large',
			corner,
			storeys: Math.max(0, ...cells.map(({ toStorey }) => toStorey))
		}
	};
}

export function readHouseNeighbors({ document, build }: PlacedSandboxHouse): HouseNeighborFace[] {
	return build.geometry.bodies.flatMap(({ footprintM, bounds }) =>
		footprintM.map((from, index) => ({
			house: document.id,
			from,
			to: footprintM[(index + 1) % footprintM.length],
			baseZ: bounds.min[2],
			topZ: bounds.max[2]
		}))
	);
}

export function readHousePart(id: string, build: HouseBuild, world: string, key: string) {
	const { bodies, dress, shells, spans, frameBars, structureBars } = build.geometry;
	const parts = [
		...bodies.flatMap((body) => {
			const slots = new Set(body.faces.length ? body.faces.map(({ slot }) => slot) : [body.slot]);
			return [...slots].map((slot) => ({
				slot,
				partId: body.faces.length ? `bodies/${body.id}/${slot}` : `bodies/${body.id}`
			}));
		}),
		...Object.entries({ shells, spans, frameBars, structureBars, ...dress }).flatMap(
			([layer, items]) =>
				items.map((item) => ({
					partId: `${layer}/${item.id}`,
					slot: 'slot' in item ? item.slot : item.role
				}))
		)
	];
	const match = parts.find(({ partId }) => encodeKey([id, partId]) === key);
	return match && { ...match, ref: createWorldReference(world, 'house-part', key) };
}

export function readSandboxStorey(house: PlacedSandboxHouse, key: string) {
	const storey = house.space.storeys.find((row) => row.key === key);
	if (!storey) return undefined;
	const quad = house.space.cells.find(({ id }) => id === storey.cellId)?.quad;
	if (!quad) return undefined;
	const program = house.programs.get(key);
	return { ...storey, quad, ...(program ? { program } : {}) };
}

export function readStoreyProgram(house: PlacedSandboxHouse) {
	type Program = StoreyProgram & Pick<CellStorey, 'storey'>;
	const rows = new Map<string, Program>();
	for (const { key, storey } of house.space.storeys) {
		const use = house.programs.get(key);
		if (use) rows.set(encodeKey([storey, use.phase, use.use]), { storey, ...use });
	}
	return [...rows.values()].sort((a, b) => a.storey - b.storey);
}

export function readOccupiedColumn(house: PlacedSandboxHouse, id: string) {
	const cell = house.space.cells.find((cell) => cell.id === id);
	if (!cell) return undefined;
	const occupied = house.cells.find((cell) => cell.id === id);
	const from = occupied?.fromStorey ?? 0;
	return {
		cell,
		baseZ: readStoreyElevation(house.space, from),
		topZ: readStoreyElevation(house.space, occupied?.toStorey ?? from)
	};
}
