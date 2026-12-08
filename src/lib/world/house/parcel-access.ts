import { distance, readVertexMean } from '../../core/geometry';
import type { Anchor } from '../../core/object';
import {
	cellCenter,
	hasFrontage,
	readCellComponents,
	readCellHops,
	readFrontageSegments,
	type CellSpace,
	type FineCell
} from '../../domain/cell-space';

type Column = Readonly<{ id: string; fromStorey: number; toStorey: number }>;

function sideAnchor(name: string, { quad }: FineCell, side: number, baseZ: number): Anchor {
	const [a, b] = quad[side];
	const [c, d] = quad[(side + 1) % quad.length];
	const length = Math.hypot(c - a, d - b);
	return {
		name,
		position: [(a + c) / 2, (b + d) / 2, baseZ],
		normal: [(d - b) / length, (a - c) / length, 0]
	};
}

function entranceCell(space: CellSpace, initial: ReadonlySet<string>, paths: readonly string[][]) {
	const frontage = space.cells.filter(hasFrontage);
	const entry = paths[0]?.[0];
	if (entry !== undefined) return frontage.find(({ id }) => id === entry);
	const segments = readFrontageSegments(space);
	if (!segments.length) return undefined;
	const center = readVertexMean(segments.map(([[a, b], [c, d]]) => [(a + c) / 2, (b + d) / 2]));
	const fitted = frontage.filter(({ id }) => initial.has(id));
	const candidates = fitted.length ? fitted : frontage;
	return candidates.sort(
		(a, b) =>
			distance(cellCenter(a), center) - distance(cellCenter(b), center) ||
			(a.id < b.id ? -1 : Number(a.id > b.id))
	)[0];
}

export function readParcelAccess(
	space: CellSpace,
	columns: readonly Column[],
	paths: readonly string[][],
	court: ReadonlySet<string>,
	built: ReadonlySet<string>
) {
	const anchors: Anchor[] = [];
	const initial = new Set(
		columns.filter(({ fromStorey, toStorey }) => toStorey > fromStorey).map(({ id }) => id)
	);
	const entry = entranceCell(space, initial, paths);

	const blocked = new Set(
		columns.filter(({ id, fromStorey }) => built.has(id) && fromStorey === 0).map(({ id }) => id)
	);
	const open = new Set(space.cells.filter(({ id }) => !blocked.has(id)).map(({ id }) => id));
	const approach =
		readCellComponents(space, open).find((group) => entry && group.includes(entry.id)) ?? [];
	const accessible =
		built.size > 0 &&
		entry &&
		(built.has(entry.id) ||
			(!initial.has(entry.id) &&
				approach.some((id) =>
					space.cells
						.find((cell) => cell.id === id)
						?.sides.some(({ neighbour }) => neighbour !== null && built.has(neighbour))
				)));
	const ownCourtAccessible =
		paths.every((path) => path.every((id) => open.has(id))) &&
		[...court].every((id) => open.has(id));
	if (
		accessible &&
		ownCourtAccessible &&
		(!space.houseRules?.requireConnectedEntrance || readCellHops(space, [...built]).has(entry.id))
	) {
		const side = entry.sides.findIndex(({ frontage }) => frontage);
		anchors.push(sideAnchor('entrance', entry, side, space.baseZ));
	}
	const courtCells = space.cells.filter(({ sides }) => sides.some(({ court }) => court));
	const sharedCourt = courtCells.find(({ id }) => built.has(id));
	if (sharedCourt)
		anchors.push(
			sideAnchor(
				'court',
				sharedCourt,
				sharedCourt.sides.findIndex(({ court }) => court),
				space.baseZ
			)
		);
	else if (court.size && ownCourtAccessible) {
		const cell = space.cells.find(({ id }) => court.has(id));
		if (cell)
			anchors.push({
				name: 'court',
				position: [...cellCenter(cell), space.baseZ],
				normal: [0, 0, 1]
			});
	}
	return {
		anchors,
		sharedCourtAccessible: !courtCells.some(({ id }) => initial.has(id)) || Boolean(sharedCourt)
	};
}
