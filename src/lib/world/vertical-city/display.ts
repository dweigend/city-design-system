import type { TerminalStock } from './occupancy';
import type { PortOpening, VerticalSpan } from './types';

/** Selects whole spans for the study window and detail limit, in canonical match order.
 * The selected spans and openings must be projected together. */
export function readVisibleVerticalLinks(
	snapshot: Readonly<{
		stock: readonly TerminalStock[];
		spans: readonly VerticalSpan[];
		openings: readonly PortOpening[];
	}>,
	visibleBuildings: ReadonlySet<string>,
	houseLimit: number
) {
	const eligible = new Set(
		snapshot.stock
			.filter(({ building }) => visibleBuildings.has(building.space.id))
			.map(({ owner }) => owner)
	);
	const owners = new Set<string>();
	const ports = new Set<string>();
	const spans: VerticalSpan[] = [];
	for (const span of snapshot.spans) {
		const pair = span.ports.map(({ object }) => object.owner);
		if (!pair.every((owner) => eligible.has(owner))) continue;
		if (owners.size + pair.filter((owner) => !owners.has(owner)).length > houseLimit) continue;
		for (const owner of pair) owners.add(owner);
		for (const { id } of span.ports) ports.add(id);
		spans.push(span);
	}
	const stock = snapshot.stock.filter(({ owner }) => owners.has(owner));
	const openings = snapshot.openings.filter(({ id }) => ports.has(id));
	return { spans, stock, openings };
}
