import type { GraphDoc } from '../../../lib/core/dataflow';
import { required } from '../../../lib/core/invariant';
import type { AddressLatticeVariant } from '../../../lib/domain/city-volume';
import { architectureGraph } from '../../../lib/world/architecture-graph';
import type { PlanInput } from '../../../lib/world/architecture-site';
import { defaults } from '../../../config/module-study';
import { studySizing } from './study-site';

/** The storey cap of one address node, from its lattice and basement choice. */
export type StoreyCap = (lattice: unknown, basement: boolean) => number;

/** Tallest address space the cell budget allows for a plan, lattice and basement choice. The
 * cell count grows by the same number of cells with every storey, so two one-storey probes
 * measure it exactly: one without and one with the basement, which takes its share of the
 * budget first. Spatial lattices on a carrier hold thousands of cells per storey (GRID-5 keeps
 * them on every grid), so the study clamps their height instead of exhausting the browser's
 * memory. */
export function readStoreyCap(input: PlanInput, lattice: AddressLatticeVariant, basement = false) {
	const op = required(architectureGraph.get('address-space'), 'address-space operation');
	const count = (below: boolean) => {
		const probe = op.run(input, {
			lattice,
			sizing: studySizing,
			storeys: defaults.minStoreys,
			basement: below
		});
		return probe.ok ? probe.value.space.cells.length : undefined;
	};
	const above = count(false);
	if (above === undefined) return defaults.maxStoreys;
	const basementCells = basement ? (count(true) ?? above) - above : 0;
	const perStorey = Math.max(1, above / defaults.minStoreys);
	const cap = Math.floor((defaults.maxAddressCells - basementCells) / perStorey);
	return Math.min(defaults.maxStoreys, Math.max(defaults.minStoreys, cap));
}

/** Storey caps on one plan, measured once per lattice and basement choice. An unknown lattice
 * keeps the full height; the address space reports it. */
export function createStoreyCaps(
	plan: PlanInput,
	lattices: readonly AddressLatticeVariant[]
): StoreyCap {
	const caps = new Map<string, number>();
	return (lattice, basement) => {
		const valid = lattices.find((id) => id === lattice);
		if (!valid) return defaults.maxStoreys;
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
