import { graphDefaults } from '$lib/world/architecture-graph';
import type { GraphDoc } from '../../../lib/core/dataflow';
import type { AddressLatticeVariant } from '../../../lib/domain/city-volume';
import { readAddressStoreyCap } from '../../../lib/world/architecture-graph';
import type { PlanInput } from '../../../lib/world/architecture-site';
import { defaults } from '../../../config/module-study';
import { studySizing } from './study-site';

/** The storey cap of one address node, from its lattice and basement choice. */
export type StoreyCap = (lattice: unknown, basement: boolean) => number;

/** Tallest address space the shared cell budget allows for the plan, lattice and basement. */
export function readStoreyCap(input: PlanInput, lattice: AddressLatticeVariant, basement = false) {
	return Math.max(
		graphDefaults.minStoreys,
		readAddressStoreyCap(input, { lattice, sizing: studySizing, basement }, studyAddressLimits) ??
			graphDefaults.maxStoreys
	);
}

export const studyAddressLimits = {
	cells: defaults.maxAddressCells,
	storeys: graphDefaults.maxStoreys
};

/** Storey caps on one plan, measured once per lattice and basement choice. An unknown lattice
 * keeps the full height; the address space reports it. */
export function createStoreyCaps(
	plan: PlanInput,
	lattices: readonly AddressLatticeVariant[]
): StoreyCap {
	const caps = new Map<string, number>();
	return (lattice, basement) => {
		const valid = lattices.find((id) => id === lattice);
		if (!valid) return graphDefaults.maxStoreys;
		const key = `${valid}/${basement}`;
		let cap = caps.get(key);
		if (cap === undefined) caps.set(key, (cap = readStoreyCap(plan, valid, basement)));
		return cap;
	};
}

/** Resolves the storeys of every address node, given as `storeys` or as `sizing.storeys`, and
 * writes them back as `storeys` clamped to that node's cap. The stage, the sidebar, the graph
 * editor and the export all read this one document. Growth steps stay; the address space
 * bounds them. */
export function clampStudyStoreys(doc: GraphDoc, capOf: StoreyCap): GraphDoc {
	const clamped = doc.nodes.map((node) => {
		if (node.op !== 'address-space') return node;
		const params = (node.params ?? {}) as Readonly<Record<string, unknown>>;
		const sizing = (params.sizing ?? {}) as Readonly<Record<string, unknown>>;
		const storeys = params.storeys ?? sizing.storeys;
		if (typeof storeys !== 'number') return node;
		const capped = Math.min(storeys, capOf(params.lattice, params.basement === true));
		if (capped === params.storeys) return node;
		return { ...node, params: { ...params, storeys: capped } };
	});
	return clamped.every((node, i) => node === doc.nodes[i]) ? doc : { ...doc, nodes: clamped };
}
