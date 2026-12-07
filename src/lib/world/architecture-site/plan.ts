import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';
import type { CellSubgridOptions, Parcel } from '../../domain/cell-space';
import { cityVolumeConfig, readCityColumns, type StructuralColumn } from '../../domain/city-volume';
import type { BuildingRights, ModulePassportRegister } from '../../domain/module-body';
import {
	TerrainGrid,
	type TerrainGridOptions,
	type TerrainGridPolygon
} from '../../domain/terrain-grid';
import { readNestedPlan, type NestedPlan } from './nested';
import { readSubgridColumns } from './subgrid';

/** Supplies a terrain carrier, keyed parcel outlines or a carrier subdivided into parcel cells. */
export type PlanInput = (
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
			/** Parcel groups that one module may span. By default each parcel stands alone. */
			rights?: BuildingRights;
	  }>
	| Readonly<{
			kind: 'polygon';
			polygons: readonly TerrainGridPolygon[];
			levels: number;
			/** Stable namespace for a block whose polygon rings can be edited. */
			namespace?: string;
			parcelsByPlanCell?: ReadonlyMap<string, readonly string[]>;
			rights?: BuildingRights;
	  }>
	| NestedPlan
) &
	Readonly<{ passport?: ModulePassportRegister }>;

/** Uniform vertical lattice spacing and the elevation of its datum, in meters. */
export type ArchitectureSizing = Readonly<{
	datumZ: number;
	levelHeightM: number;
	/** Overrides plan heights without changing their horizontal addresses. */
	storeys?: number;
	/** Overrides the city column cap for this site. */
	maxLevels?: number;
	/** Unsigned seed of the spatial fields. */
	spatialSeed?: number;
	/** Adds a full addressed storey beneath the datum floor. */
	basement?: boolean;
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

function validateLevels(levels: number, maxLevels?: number) {
	const cap = maxLevels ?? cityVolumeConfig.maximumColumnLevels;
	if (!Number.isSafeInteger(cap) || cap < 1)
		throw new RangeError('Expected a positive whole city level cap');
	if (!Number.isInteger(levels) || levels < 1 || levels > cap)
		throw new RangeError(`City columns require 1–${cap} whole levels`);
}

function readCarrierGrid(
	{ grid, levels }: Extract<PlanInput, { kind: 'carrier' | 'nested' }>,
	maxLevels?: number
) {
	validateLevels(levels, maxLevels);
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
	{ maxLevels, levelHeightM, storeys, datumZ }: ArchitectureSizing
): ArchitecturePlan {
	switch (input.kind) {
		case 'subgrid': {
			const rights = input.rights && { rights: input.rights };
			if (storeys === undefined)
				return { ...readSubgridColumns(input.parcels, input.variant, input.options), ...rights };
			validateLevels(storeys, maxLevels);
			const parcels = input.parcels.map((parcel) => ({ ...parcel, storeyCount: storeys }));
			return { ...readSubgridColumns(parcels, input.variant, input.options), ...rights };
		}
		case 'nested': {
			const nested = { ...input, levels: storeys ?? input.levels };
			return readNestedPlan(readCarrierGrid(nested, maxLevels), nested, levelHeightM);
		}
		case 'polygon': {
			const plan = readCarrierPlan(
				{
					...input,
					kind: 'carrier',
					grid: TerrainGrid.fromPolygons(input.polygons, input.namespace),
					levels: storeys ?? input.levels
				},
				maxLevels
			);
			return {
				...plan,
				...(input.rights && { rights: input.rights }),
				columns: plan.columns.map((column) => ({
					...column,
					groundAtHub: datumZ,
					corners: column.corners.map(({ id, position: [east, north] }) => ({
						id,
						position: [east, north, datumZ] as Vec3
					}))
				}))
			};
		}
		case 'carrier':
			return readCarrierPlan({ ...input, levels: storeys ?? input.levels }, maxLevels);
		default:
			throw new RangeError('Unknown architecture plan kind');
	}
}
