import { encodeKey } from '../../core/ref';
import { readClusters, type AddressSpace, type CellRef } from '../../domain/address-space';
import type { Occupancy } from '../../domain/module-body';

function readComponentStarts(space: AddressSpace, cells: readonly CellRef[]) {
	const components = readClusters(space, () => true, cells);
	if (components.length < 2) return [];
	const byCell = new Map(
		components.flatMap((cells) => cells.map((cell) => [cell, cells] as const))
	);
	const starts = new Map<readonly CellRef[], CellRef>();
	// Use fill order so extending a component above its first bay keeps its ID.
	for (const cell of cells) {
		const part = byCell.get(cell);
		if (part && !starts.has(part)) starts.set(part, cell);
	}
	return [...starts];
}

function reserveSplitId(owner: string, start: CellRef, reserved: Set<string>) {
	const base = `growth-component/${encodeKey([owner, start])}`;
	let id = base;
	for (let suffix = 1; reserved.has(id); suffix++) id = `${base}/${suffix}`;
	reserved.add(id);
	return id;
}

export function splitDisconnectedOwners(
	space: AddressSpace,
	occupancy: Occupancy,
	seed: Occupancy
): Occupancy {
	const result = new Map(occupancy);
	const reserved = new Set(occupancy.values());
	for (const [owner, entries] of Map.groupBy(occupancy, ([, owner]) => owner)) {
		const cells = entries.map(([cell]) => cell);
		const components = readComponentStarts(space, cells);
		const first = cells.find((cell) => seed.get(cell) === owner) ?? cells[0];
		for (const [part, start] of components) {
			if (part.includes(first)) continue;
			const id = reserveSplitId(owner, start, reserved);
			for (const cell of part) result.set(cell, id);
		}
	}
	return result;
}
