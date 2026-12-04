/** Module: Builds an address space from a terrain carrier or parcel subgrid. */

import type { Result } from '../../core/dataflow';
import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';
import {
	createAddressSpace,
	type AddressSpace,
	type AddressSpaceResult,
	type SolidProvenance
} from '../../domain/address-space';
import { cellSubgridCatalog, type CellSubgridOptions, type Parcel } from '../../domain/cell-space';
import {
	cityVolumeConfig,
	createCityLattice,
	createStructuralColumns,
	latticeVariants,
	readCityColumns,
	type CityLattice,
	type LatticeVariant,
	type StructuralColumn
} from '../../domain/city-volume';
import { planVariants, TerrainGrid, type TerrainGridOptions } from '../../domain/terrain-grid';
import type { BuildingRights } from '../../domain/module-body';
import { readNestedPlan, type NestedPlan } from './nested';
import { ParcelSeamError } from './seam';
import { readSubgridColumns } from './subgrid';

export {
	/** Subdivision choices for the parcels of a terrain carrier. */
	parcelSubdivisionChoices,
	/** An ID from the registered nested parcel subdivisions. */
	type ParcelSubdivision
} from './nested';

/** All direct plan choices, retaining their registry origin and display order. */
export const planGridChoices = Object.freeze([
	...planVariants.map((id) => Object.freeze({ kind: 'carrier' as const, id })),
	...cellSubgridCatalog.ids.map((id) => Object.freeze({ kind: 'subgrid' as const, id }))
]);

/** All direct 3D choices in city lattice registry order. */
export const latticeChoices = latticeVariants;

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
}>;

/** Ordered columns and the lattice and address space built over them. */
export type ArchitectureSite = Readonly<{
	columns: readonly StructuralColumn[];
	lattice: CityLattice;
	space: AddressSpace;
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>;
	/** Explicit shared holdings supplied by a nested plan. */
	rights?: BuildingRights;
	/** Selected carrier outlines in nested plan order. */
	parcels?: readonly Parcel[];
}>;

/** An addressed site or the declared stage at which its input fails. */
export type ArchitectureSiteResult = Result<
	ArchitectureSite,
	| 'invalid-plan'
	| 'uneven-parcel-seam'
	| 'empty-plan'
	| 'invalid-lattice'
	| Extract<AddressSpaceResult, { ok: false }>['code']
>;

function validateCarrierGrid(grid: TerrainGrid) {
	const cells = new Map(grid.cells.map((cell) => [cell.id, cell]));
	const vertices = new Set(grid.vertices.map(({ id }) => id));
	if (cells.size !== grid.cells.length || vertices.size !== grid.vertices.length)
		throw new RangeError('Expected unique carrier addresses');
	for (const { vertexIds, neighbors } of grid.cells)
		if (vertexIds.length !== neighbors.length || vertexIds.some((id) => !vertices.has(id)))
			throw new RangeError('Carrier cell names an invalid ring');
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

function readPlan(
	input: PlanInput,
	{ maxLevels, levelHeightM }: ArchitectureSizing
): Pick<ArchitectureSite, 'columns' | 'parcelsByPlanCell' | 'parcels' | 'rights'> {
	if (input.kind === 'carrier' || input.kind === 'nested') {
		const cap = maxLevels ?? cityVolumeConfig.maximumColumnLevels;
		if (!Number.isSafeInteger(cap) || cap < 1)
			throw new RangeError('Expected a positive whole city level cap');
		if (!Number.isInteger(input.levels) || input.levels < 1 || input.levels > cap)
			throw new RangeError(`City columns require 1–${cap} whole levels`);
	}
	switch (input.kind) {
		case 'subgrid':
			return readSubgridColumns(input.parcels, input.variant, input.options);
		case 'nested': {
			const grid = 'identity' in input.grid ? input.grid : TerrainGrid.create(input.grid);
			if ('identity' in input.grid) validateCarrierGrid(grid);
			return readNestedPlan(grid, input, levelHeightM);
		}
		case 'carrier': {
			const grid = 'identity' in input.grid ? input.grid : TerrainGrid.create(input.grid);
			if ('identity' in input.grid) validateCarrierGrid(grid);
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
		default:
			throw new RangeError('Unknown architecture plan kind');
	}
}

function readProvenance(
	lattice: CityLattice,
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>
): SolidProvenance {
	const bays = new Map(lattice.cells.map((bay) => [bay.id, bay]));
	return new Map(
		lattice.solids.map(({ id, bay, planCells }) => {
			const touched = planCells ?? [required(bays.get(bay), 'solid owner bay').planCellId];
			return [
				id,
				{
					planCells: touched,
					parcels: [
						...new Set(
							touched.flatMap((plan) => required(parcelsByPlanCell.get(plan), 'plan parcels'))
						)
					]
				}
			];
		})
	);
}

/** Builds one addressed site through the common structural-column and city-lattice pipeline.
 * Parcel seams join by shared corner IDs and matching oriented intervals. */
export function createArchitectureSite(
	input: PlanInput,
	variant: LatticeVariant,
	sizing: ArchitectureSizing
): ArchitectureSiteResult {
	let plan: ReturnType<typeof readPlan>;
	try {
		plan = readPlan(input, sizing);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return {
			ok: false,
			code: error instanceof ParcelSeamError ? 'uneven-parcel-seam' : 'invalid-plan',
			message: error.message
		};
	}
	if (!plan.columns.length)
		return { ok: false, code: 'empty-plan', message: 'The plan has no buildable columns' };
	if (
		[...plan.parcelsByPlanCell.values()].some(
			(ids) =>
				!ids.length ||
				ids.some((id) => typeof id !== 'string' || !id) ||
				new Set(ids).size !== ids.length
		)
	)
		return {
			ok: false,
			code: 'invalid-provenance',
			message: 'Every column must name its source parcels'
		};

	const parcelsByPlanCell = new Map(
		[...plan.parcelsByPlanCell].map(([id, parcels]) => [id, Object.freeze([...parcels])])
	);
	try {
		const columns = createStructuralColumns(plan.columns, sizing.maxLevels);
		const lattice = createCityLattice(columns, sizing.datumZ, variant, sizing);
		const space = createAddressSpace(lattice, readProvenance(lattice, parcelsByPlanCell));
		return space.ok
			? {
					ok: true,
					value: {
						columns,
						lattice,
						space: space.value,
						parcelsByPlanCell,
						...(plan.parcels && { parcels: plan.parcels, rights: plan.rights })
					}
				}
			: space;
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return { ok: false, code: 'invalid-lattice', message: error.message };
	}
}
