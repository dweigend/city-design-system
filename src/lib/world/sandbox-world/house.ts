import { encodeKey } from '../../core/ref';
import { type CellStorey, type StoreyProgram } from '../../domain/cell-space';
import { readHouseScale } from '../../domain/house-dress';
import type { SandboxPlacement } from '../../domain/sandbox-document';
import { placeParcelHouseAsset } from '../asset-registry';
import { readParcelContactEdges, type ParcelSpaceSite } from '../city-site';
import type { BodyId, HouseNeighborFace } from '../house';
import type { SandboxHouseRecipe } from './recipe';
import { editHouseColumns } from './columns';

type ParcelHouse = Extract<ReturnType<typeof placeParcelHouseAsset>, { status: 'placed' }>;

/** Occupied vertical interval at one fine-cell address. */
export type OccupiedCell = Readonly<{ id: string; fromStorey: number; toStorey: number }>;

/** House/1 build and the city addresses used to edit or inspect it. */
export type PlacedSandboxHouse = ParcelHouse &
	Readonly<{
		id: string;
		bodiesByCell: ReadonlyMap<string, readonly BodyId[]>;
		cells: readonly OccupiedCell[];
		programs: ReadonlyMap<string, StoreyProgram>;
		features: Readonly<{ large: boolean; corner: boolean; storeys: number }>;
	}>;

/** A fitted house or the site's garden reason. */
export type SandboxHouseResult =
	PlacedSandboxHouse | Exclude<ReturnType<typeof placeParcelHouseAsset>, ParcelHouse>;

export function resolveSandboxHouse(
	placement: SandboxPlacement,
	site: ParcelSpaceSite,
	recipe: SandboxHouseRecipe,
	neighbors?: readonly HouseNeighborFace[]
): SandboxHouseResult {
	const bodiesByCell = new Map<string, readonly BodyId[]>();
	const edit = placement.cellOverrides && editHouseColumns(placement.cellOverrides);
	const result = placeParcelHouseAsset(
		placement.assetId,
		site,
		placement.params,
		placement.seed,
		neighbors,
		{
			edit(document, space, columns) {
				for (const [id, { prisms }] of columns)
					bodiesByCell.set(
						id,
						prisms.map(({ id }) => id)
					);
				return edit?.(document, space, columns) ?? document;
			}
		}
	);
	if (result.status !== 'placed') return result;
	const { space, build, datumIndex, parcel, portal } = result;
	const bodies = new Map(build.geometry.bodies.map((body) => [body.id, body]));
	const cells = [...bodiesByCell].flatMap(([id, bodyIds]): OccupiedCell[] => {
		const storeys = Math.max(0, ...bodyIds.map((id) => bodies.get(id)?.stories ?? 0));
		return storeys > 0 ? [{ id, fromStorey: 0, toStorey: storeys }] : [];
	});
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
		bodiesByCell,
		cells,
		programs,
		features: {
			large: readHouseScale(parcel.areaM2) === 'large',
			corner,
			storeys: Math.max(0, ...cells.map(({ toStorey }) => toStorey))
		}
	};
}

export function readHouseNeighbors({ id: house, build }: PlacedSandboxHouse): HouseNeighborFace[] {
	return build.geometry.bodies.flatMap(({ footprintM, bounds }) =>
		footprintM.map((from, index) => ({
			house,
			from,
			to: footprintM[(index + 1) % footprintM.length],
			baseZ: bounds.min[2],
			topZ: bounds.max[2]
		}))
	);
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
