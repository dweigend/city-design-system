import type { PlanInput } from '../architecture-site';
import { addressSpaceOp, type AddressSpaceParameters } from './address-space';

/** Measures the number of whole storeys that fit an address budget. The above-grade
 * solids repeat per storey, and the basement borrows a fixed share of the budget. A zero
 * result means even the first storey would exceed the budget. Returns undefined for an invalid address space. */
export function readAddressStoreyCap(
	plan: PlanInput,
	parameters: Omit<AddressSpaceParameters, 'storeys'>,
	limits: Readonly<{ cells: number; storeys: number }>,
	address = addressSpaceOp.run
): number | undefined {
	const storeys = /* Exact arithmetic: one storey isolates the cost per level. */ 1;
	const above = address(plan, { ...parameters, storeys, basement: false });
	if (!above.ok) return;
	const perStorey = above.value.space.cells.length;
	const first = parameters.basement ? address(plan, { ...parameters, storeys }) : above;
	if (!first.ok || !perStorey) return;
	const basementCells = first.value.space.cells.length - perStorey;
	return Math.max(
		0,
		Math.min(limits.storeys, Math.floor((limits.cells - basementCells) / perStorey))
	);
}
