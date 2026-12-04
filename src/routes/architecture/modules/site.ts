import type { Vec3 } from '../../../lib/core/geometry';
import {
	createSubgridSpace,
	parcelEdgeId,
	type FineCell,
	type Parcel
} from '../../../lib/domain/cell-space';
import {
	createCityLattice,
	type CityLattice,
	type LatticeVariant
} from '../../../lib/domain/city-volume';
import { defaults, latticeChoices, planGridChoices } from '../../../config/module-study';
import { createAddressSpace, type AddressSpace } from './address';

export type PlanGrid = (typeof planGridChoices)[number];
export type LatticeChoice = (typeof latticeChoices)[number] & LatticeVariant;

/** One study parcel: a frontage rectangle starting at `x0` along the street. */
function studyParcel(id: string, x0: number): Parcel {
	const { parcelWidthM: w, parcelDepthM: d } = defaults;
	const ring = [
		[x0, 0],
		[x0 + w, 0],
		[x0 + w, d],
		[x0, d]
	] as const;
	return {
		id,
		corners: ring.map((position, i) => ({ id: `${id}${i}`, position })),
		frontage: [parcelEdgeId(`${id}0`, `${id}1`)],
		baseZ: 0,
		storeyCount: defaults.storeys,
		storeyHeightM: defaults.studyStoreyHeightM
	};
}

/** The two adjoining study parcels, west and east of one shared seam. */
export const studyParcels: readonly Parcel[] = [
	studyParcel('west', 0),
	studyParcel('east', defaults.parcelWidthM)
];

/** Parcel groups with shared building rights. The fixed example shares them across the seam. */
export type BuildingRights = readonly (readonly string[])[];
export const sharedRights: BuildingRights = [studyParcels.map(({ id }) => id)];

const cornerKey = ([x, y]: readonly number[]) =>
	`${x.toFixed(defaults.cornerKeyDecimals)},${y.toFixed(defaults.cornerKeyDecimals)}`;

/** Lattice columns over the fine cells of every parcel. Corners merge by their rounded plan
 * position, so cells of both parcels meet across the seam as neighbours. */
function readColumns(cells: readonly FineCell[]) {
	const sideKey = (cell: FineCell, i: number) =>
		[cornerKey(cell.quad[i]), cornerKey(cell.quad[(i + 1) % cell.quad.length])].sort().join('|');
	const owners = new Map<string, string[]>();
	for (const cell of cells)
		for (const i of cell.quad.keys())
			owners.set(sideKey(cell, i), [...(owners.get(sideKey(cell, i)) ?? []), cell.id]);
	return cells.map((cell) => ({
		planCellId: cell.id,
		corners: cell.quad.map((point) => ({
			id: cornerKey(point),
			position: [point[0], point[1], 0] as Vec3
		})),
		neighbors: cell.quad.map(
			(_, i) => (owners.get(sideKey(cell, i)) ?? []).find((id) => id !== cell.id) ?? null
		),
		levels: defaults.storeys
	}));
}

/** The study site: parcels, building rights, the spatial lattice over their plan grid and its
 * address space. The grid is the internal reference system, never part of a module (GRID-8). */
export type Site = Readonly<{
	grid: PlanGrid;
	lattice: CityLattice;
	latticeChoice: LatticeChoice;
	parcels: readonly Parcel[];
	rights: BuildingRights;
	space: AddressSpace;
	/** Parcel ID of a cell. */
	parcelOf(cell: string): string;
}>;

export function createSite(
	grid: PlanGrid,
	latticeChoice: LatticeChoice,
	rights: BuildingRights = sharedRights
): Site {
	const spaces = studyParcels.map((parcel) =>
		createSubgridSpace(parcel, grid, { refinementRounds: defaults.cornerQuadRounds })
	);
	const parcelOfPlan = new Map(
		spaces.flatMap((space) => space.cells.map((cell) => [cell.id, space.id] as const))
	);
	const lattice = createCityLattice(
		readColumns(spaces.flatMap((space) => space.cells)),
		0,
		latticeChoice,
		{ levelHeightM: defaults.studyStoreyHeightM }
	);
	const space = createAddressSpace(lattice);
	return {
		grid,
		lattice,
		latticeChoice,
		parcels: studyParcels,
		rights,
		space,
		parcelOf: (cell) => parcelOfPlan.get(space.planOf(cell)) ?? ''
	};
}
