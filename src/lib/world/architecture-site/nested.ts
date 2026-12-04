import { distance } from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	cellSubgridCatalog,
	parcelEdgeId,
	type CellSubgridOptions,
	type Parcel
} from '../../domain/cell-space';
import type { BuildingRights } from '../../domain/module-body';
import type { TerrainGrid, TerrainGridCell, TerrainGridOptions } from '../../domain/terrain-grid';
import { readSubgridColumns } from './subgrid';

/** Parcel subdivisions supported on a terrain carrier, in catalog order. */
export const parcelSubdivisionChoices = cellSubgridCatalog.ids;

/** An ID from the registered nested parcel subdivisions. */
export type ParcelSubdivision = (typeof parcelSubdivisionChoices)[number];

/** Subdivides dry carrier parcels and records the explicit holdings for occupancy. */
export type NestedPlan = Readonly<{
	kind: 'nested';
	grid: TerrainGrid | TerrainGridOptions;
	variant: ParcelSubdivision;
	levels: number;
	options?: CellSubgridOptions;
	/** Optional dry carrier cell IDs. Subdivision keeps carrier order. */
	parcelIds?: readonly string[];
	/** Holdings whose parcels can be occupied by one module. */
	sharedRights?: BuildingRights;
}>;

type Ground = ReadonlyMap<string, TerrainGrid['vertices'][number]['position']>;

function readParcel(
	cell: TerrainGridCell,
	ground: Ground,
	levels: number,
	levelHeightM: number
): Parcel {
	if (cell.vertexIds.length < /* Exact arithmetic: minimum polygon corners. */ 3)
		throw new RangeError('A carrier parcel needs at least three corners');
	const ring = cell.vertexIds.map((id) => required(ground.get(id), 'carrier parcel vertex'));
	const corners = Object.freeze(
		ring.map(([x, y], i) =>
			Object.freeze({
				id: cell.vertexIds[i],
				position: Object.freeze([x, y] as const)
			})
		)
	);
	const sides = corners.map((a, i) => {
		const b = corners[(i + 1) % corners.length];
		return { id: parcelEdgeId(a.id, b.id), length: distance(a.position, b.position) };
	});
	// The longest edge supplies frontage; an addressed edge breaks equal-length ties.
	const front = sides.reduce((a, b) =>
		a.length > b.length || (a.length === b.length && a.id < b.id) ? a : b
	);
	return Object.freeze({
		id: cell.id,
		corners,
		frontage: Object.freeze([front.id]),
		baseZ: cell.centerHeight ?? ring.reduce((sum, point) => sum + point[2], 0) / ring.length,
		storeyCount: levels,
		storeyHeightM: levelHeightM
	});
}

/** Builds parcel subdivisions in carrier order, with terrain elevations along their shared edges. */
export function readNestedPlan(grid: TerrainGrid, input: NestedPlan, levelHeightM: number) {
	cellSubgridCatalog.get(input.variant);
	const available = grid.cells.filter(
		({ groundKind }) => groundKind === undefined || groundKind === 'dry'
	);
	const selected = input.parcelIds && new Set(input.parcelIds);
	if (selected && selected.size !== input.parcelIds?.length)
		throw new RangeError('Nested plan parcel selection must be unique');
	const cells = selected ? available.filter(({ id }) => selected.has(id)) : available;
	if (selected && cells.length !== selected.size)
		throw new RangeError('Nested plan parcel selection must name dry carrier cells');
	const ids = new Set(cells.map(({ id }) => id));
	const rights = Object.freeze(
		(input.sharedRights ?? []).map((holding) => {
			if (!holding.length || new Set(holding).size !== holding.length)
				throw new RangeError('Nested plan holdings must contain unique parcel IDs');
			if (holding.some((id) => !ids.has(id)))
				throw new RangeError('Nested plan holdings must name selected carrier parcels');
			return Object.freeze([...holding]);
		})
	);
	const ground = new Map(grid.vertices.map(({ id, position }) => [id, position]));
	const parcels = cells.map((cell) => readParcel(cell, ground, input.levels, levelHeightM));
	return {
		...readSubgridColumns(
			parcels,
			input.variant,
			input.options,
			new Map(grid.vertices.map(({ id, position }) => [id, position[2]]))
		),
		parcels: Object.freeze(parcels),
		rights
	};
}
