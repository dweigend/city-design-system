/** Module: Builds an address space from a terrain carrier or parcel subgrid. */

import type { Result } from '../../core/dataflow';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import {
	createAddressSpace,
	type AddressSpace,
	type AddressSpaceResult,
	type SolidProvenance
} from '../../domain/address-space';
import { cellSubgridCatalog, type Parcel } from '../../domain/cell-space';
import {
	createCityLattice,
	createCityLatticeBuilder,
	createStructuralColumns,
	addressLatticeVariants,
	type CityLattice,
	type AddressLatticeVariant,
	type StructuralColumn
} from '../../domain/city-volume';
import { planVariants } from '../../domain/terrain-grid';
import type { BuildingRights, ModulePassportRegister } from '../../domain/module-body';
import { readPlan, type ArchitecturePlan, type ArchitectureSizing, type PlanInput } from './plan';
import { ParcelSeamError } from './seam';

export {
	/** Subdivision choices for the parcels of a terrain carrier. */
	parcelSubdivisionChoices,
	/** An ID from the registered nested parcel subdivisions. */
	type ParcelSubdivision
} from './nested';

/** All direct plan choices, retaining their registry origin and display order. */
export const planGridChoices = Object.freeze([
	...planVariants.map((id) => Object.freeze({ kind: 'carrier' as const, id })),
	...cellSubgridCatalog.ids.map((id) => Object.freeze({ kind: 'subgrid' as const, id })),
	Object.freeze({ kind: 'polygons' as const, id: 'polygon-block' as const })
]);

/** All direct 3D choices in city lattice registry order. */
export const latticeChoices = addressLatticeVariants;

export type {
	/** Uniform vertical lattice spacing and the elevation of its datum, in meters. */
	ArchitectureSizing,
	/** Supplies a terrain carrier, keyed parcel outlines or a carrier subdivided into parcel cells. */
	PlanInput
} from './plan';

/** Ordered columns and the lattice and address space built over them. */
export type ArchitectureSite = Readonly<{
	columns: readonly StructuralColumn[];
	lattice: CityLattice;
	space: AddressSpace;
	parcelsByPlanCell: ReadonlyMap<string, readonly string[]>;
	/** Explicit shared holdings supplied by a nested plan. */
	rights?: BuildingRights;
	passport?: ModulePassportRegister;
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

/** The plan's display parcels and building rights, each only where the plan names them. */
function readParcelRights({ parcels, rights }: ArchitecturePlan) {
	return { ...(parcels && { parcels }), ...(rights && { rights }) };
}

function buildArchitectureSite(
	buildLattice: typeof createCityLattice,
	input: PlanInput,
	variant: AddressLatticeVariant,
	sizing: ArchitectureSizing
): ArchitectureSiteResult {
	let plan: ArchitecturePlan;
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
		// In the BCC carrier, bay sides are part of the lattice address. Parcel
		// subdivisions add working cuts inside that addressable envelope.
		const spatialScopes =
			variant === 'voronoi-3d' || (variant === 'bcc' && input.kind !== 'carrier')
				? new Map(
						[...parcelsByPlanCell].map(([id, parcels]) => [id, encodeKey(parcels.toSorted())])
					)
				: undefined;
		const lattice = buildLattice(columns, sizing.datumZ, variant, { ...sizing, spatialScopes });
		const space = createAddressSpace(lattice, readProvenance(lattice, parcelsByPlanCell));
		return space.ok
			? {
					ok: true,
					value: {
						columns,
						lattice,
						space: space.value,
						parcelsByPlanCell,
						...readParcelRights(plan),
						...(input.passport && { passport: input.passport })
					}
				}
			: space;
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return { ok: false, code: 'invalid-lattice', message: error.message };
	}
}

/** Builds one addressed site through the common structural-column and city-lattice pipeline.
 * Parcel seams join by shared corner IDs and matching oriented intervals. */
export const createArchitectureSite = buildArchitectureSite.bind(undefined, createCityLattice);

/** Builds independent addressed sites, reusing lattice source tiles for the latest spatial variant and seed. */
export function createArchitectureSiteBuilder(): typeof createArchitectureSite {
	return buildArchitectureSite.bind(undefined, createCityLatticeBuilder());
}
