import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';
import type { CellSubgridOptions, Parcel } from '../../domain/cell-space';
import { cityVolumeConfig, readCityColumns, type StructuralColumn } from '../../domain/city-volume';
import type { BuildingRights } from '../../domain/module-body';
import { TerrainGrid, type TerrainGridOptions } from '../../domain/terrain-grid';
import { readNestedPlan, type NestedPlan } from './nested';
import { readSubgridColumns } from './subgrid';

/** Supplies a terrain carrier, keyed parcel outlines or a carrier subdivided into parcel cells. */
export type PlanInput =
	| Readonly<{
			kind: 'carrier';
			grid: TerrainGrid | TerrainGridOptions;
			/** Nominal levels of every carrier column. */
			levels: number;
			/** Parcel provenance by plan cell. By default each plan cell is its own parcel. */
			parcelsByPlanCell?: ReadonlyMap<string, readonly string[]>;
	  }>
	| Readonly<{
			kind: 'subgrid';
			variant: string;
			parcels: readonly Parcel[];
			options?: CellSubgridOptions;
	  }>
	| NestedPlan;

/** Uniform vertical lattice spacing and the elevation of its datum, in meters. */
export type ArchitectureSizing = Readonly<{
	datumZ: number;
	levelHeightM: number;
	maxLevels?: number;
	/** Unsigned seed of the spatial fields. */
	spatialSeed?: number;
}>;

export type ArchitecturePlan = Readonly<{
	columns: readonly StructuralColumn[];
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>;
	rights?: BuildingRights;
	parcels?: readonly Parcel[];
}>;

function validateCarrierEdges(
	grid: TerrainGrid,
	cells: ReadonlyMap<string, TerrainGrid['cells'][number]>
) {
	for (const { faceId, side, opposite } of readEdgeIncidence(grid.cells)) {
		const next = required(cells.get(faceId), 'incident plan cell').neighbors[side];
		if (next !== (opposite?.id ?? null))
			throw new RangeError('Carrier neighbor does not match the addressed edge');
		if (
			opposite &&
			(!opposite.reversed || cells.get(opposite.id)?.neighbors[opposite.side] !== faceId)
		)
			throw new RangeError('Carrier edge must have reciprocal neighbors and opposite winding');
	}
}

function validateCarrierGrid(grid: TerrainGrid) {
	const cells = new Map(grid.cells.map((cell) => [cell.id, cell]));
	const vertices = new Set(grid.vertices.map(({ id }) => id));
	if (cells.size !== grid.cells.length || vertices.size !== grid.vertices.length)
		throw new RangeError('Expected unique carrier addresses');
	for (const { vertexIds, neighbors } of grid.cells)
		if (vertexIds.length !== neighbors.length || vertexIds.some((id) => !vertices.has(id)))
			throw new RangeError('Carrier cell names an invalid ring');
	validateCarrierEdges(grid, cells);
}

function readCarrierGrid(
	{ grid, levels }: Extract<PlanInput, { kind: 'carrier' | 'nested' }>,
	maxLevels?: number
) {
	const cap = maxLevels ?? cityVolumeConfig.maximumColumnLevels;
	if (!Number.isSafeInteger(cap) || cap < 1)
		throw new RangeError('Expected a positive whole city level cap');
	if (!Number.isInteger(levels) || levels < 1 || levels > cap)
		throw new RangeError(`City columns require 1–${cap} whole levels`);
	if (!('identity' in grid)) return TerrainGrid.create(grid);
	validateCarrierGrid(grid);
	return grid;
}

function readCarrierPlan(input: Extract<PlanInput, { kind: 'carrier' }>, maxLevels?: number) {
	const grid = readCarrierGrid(input, maxLevels);
	const columns = readCityColumns(
		grid,
		() => ({ levels: input.levels, kind: 'detached' }),
		maxLevels
	);
	const parcelsByPlanCell = new Map(
		grid.cells.map(({ id }) => [
			id,
			input.parcelsByPlanCell ? (input.parcelsByPlanCell.get(id) ?? []) : [id]
		])
	);
	return { columns, parcelsByPlanCell };
}

export function readPlan(
	input: PlanInput,
	{ maxLevels, levelHeightM }: ArchitectureSizing
): ArchitecturePlan {
	switch (input.kind) {
		case 'subgrid':
			return readSubgridColumns(input.parcels, input.variant, input.options);
		case 'nested':
			return readNestedPlan(readCarrierGrid(input, maxLevels), input, levelHeightM);
		case 'carrier':
			return readCarrierPlan(input, maxLevels);
		default:
			throw new RangeError('Unknown architecture plan kind');
	}
}
