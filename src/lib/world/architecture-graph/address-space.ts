import type { Op } from '../../core/dataflow';
import {
	restoreAddressSpace,
	createAddressSpace,
	type SolidProvenance
} from '../../domain/address-space';
import type { AddressLatticeVariant } from '../../domain/city-volume';
import {
	createArchitectureSite,
	createArchitectureSiteBuilder,
	type ArchitectureSite,
	type ArchitectureSiteResult,
	type ArchitectureSizing,
	type PlanInput
} from '../architecture-site';

/** Lattice choice and dimensional parameters of the address-space node. */
export type AddressSpaceParameters = Readonly<{
	lattice: AddressLatticeVariant;
	sizing: ArchitectureSizing;
	/** Whole storeys above the plan, overriding its nominal height. */
	storeys?: number;
	/** Extends the occupied ground footprint by one addressed storey. */
	basement?: boolean;
}>;

type AddressCheckpoint = Omit<ArchitectureSite, 'space'> & { provenance: SolidProvenance };
// The site builders publish frozen records and arrays with shared joints and corners.
// Copy that data once per evaluation and preserve each shared reference in the copy.
function copySiteData() {
	const copies = new WeakMap<object, object>();
	function copy<T>(value: T): T {
		if (!value || typeof value !== 'object') return value;
		const previous = copies.get(value);
		if (previous) return previous as T;
		let next: object;
		if (Array.isArray(value)) next = value.map(copy);
		else {
			const fields = { ...value } as Record<string, unknown>;
			for (const key of Object.keys(fields)) fields[key] = copy(fields[key]);
			next = fields;
		}
		copies.set(value, next);
		return Object.freeze(next) as T;
	}
	return copy;
}

const addressCheckpoint = {
	save({ space, ...site }: ArchitectureSite): AddressCheckpoint {
		return {
			...site,
			provenance: new Map(
				space.cells.map(({ id, planCells, parcels }) => [id, { planCells, parcels }])
			)
		};
	},
	restore(snapshot: unknown): ArchitectureSite {
		const { provenance, ...site } = snapshot as AddressCheckpoint;
		const space = createAddressSpace(site.lattice, provenance);
		if (!space.ok) throw new RangeError(space.message);
		return { ...site, space: space.value };
	},
	memoize({
		space,
		columns,
		lattice,
		parcelsByPlanCell,
		parcels,
		rights,
		passport
	}: ArchitectureSite) {
		const provenance = new Map(parcelsByPlanCell);
		return (): ArchitectureSite => {
			const copy = copySiteData();
			return {
				columns: copy(columns),
				lattice: copy(lattice),
				parcelsByPlanCell: new Map(Array.from(provenance, ([id, plans]) => [id, copy(plans)])),
				...(parcels && { parcels: copy(parcels) }),
				...(rights && { rights: copy(rights) }),
				...(passport && { passport: structuredClone(passport) }),
				space: restoreAddressSpace(copy(space.cells))
			};
		};
	}
};

function buildSite(
	build: typeof createArchitectureSite,
	input: PlanInput,
	{ lattice, sizing, storeys, basement }: AddressSpaceParameters
): ArchitectureSiteResult {
	return build(input, lattice, {
		...sizing,
		storeys: storeys ?? sizing.storeys,
		basement: basement === true
	});
}

/** Runs addressing for independent sites while keeping the most recent seeded source tiles. */
export function createAddressSpaceRunner() {
	return buildSite.bind(undefined, createArchitectureSiteBuilder());
}

/** Builds columns, lattice and addresses for the supplied lattice solids from a plan. */
export const addressSpaceOp = Object.freeze({
	id: 'address-space' as const,
	ports: Object.freeze({ inputs: Object.freeze(['plan']), outputs: Object.freeze(['site']) }),
	version: '5',
	portSpecs: {
		inputs: [{ name: 'plan', kind: 'plan' }],
		outputs: [{ name: 'site', kind: 'site' }]
	},
	checkpoint: addressCheckpoint,
	run: (input, parameters) => buildSite(createArchitectureSite, input, parameters)
} satisfies Op<
	PlanInput,
	ArchitectureSite,
	AddressSpaceParameters,
	Extract<ArchitectureSiteResult, { ok: false }>['code']
>);
