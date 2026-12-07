import { measurePointSegmentDistance, readVertexMean, type Vec2 } from '../../core/geometry';
import type { CellSide } from './sides';
import type { CellSpace, FineCell } from './types';

/** Breadth-first hop counts from the seed cells across shared sides, in seed and side traversal order. */
export function readCellHops(
	space: CellSpace,
	seeds: readonly string[]
): ReadonlyMap<string, number> {
	const byId = new Map(space.cells.map((cell) => [cell.id, cell]));
	const result = new Map(
		seeds.map((id) => /* Exact arithmetic: graph seeds start at zero steps. */ [id, 0])
	);
	let frontier = [...seeds];
	while (frontier.length) {
		const next: string[] = [];
		for (const id of frontier)
			for (const { neighbour } of byId.get(id)?.sides ?? [])
				if (neighbour && !result.has(neighbour)) {
					result.set(neighbour, (result.get(id) ?? 0) + 1);
					next.push(neighbour);
				}
		frontier = next;
	}
	return result;
}

const onBoundary = (cell: FineCell) => cell.sides.some(({ neighbour }) => neighbour === null);
/** Cells touching the frontage. */
export function hasFrontage(cell: FineCell): boolean {
	return cell.sides.some(({ frontage }) => frontage);
}

function isSeamEdge(edge: string): boolean {
	if (!edge.startsWith('[')) return false;
	try {
		const parsed: unknown = JSON.parse(edge);
		return (
			Array.isArray(parsed) &&
			parsed.length === /* Exact arithmetic: seam tuples have tag and two corners. */ 3 &&
			parsed[0] === 'seam'
		);
	} catch {
		return false;
	}
}

/** An outside side of the parcel. Strip subdivisions also have internal, unmatched seam sides. */
export function isParcelEdge({ neighbour, edge }: CellSide): boolean {
	return neighbour === null && edge !== null && !isSeamEdge(edge);
}

/** Hop depth of every cell from sides with no neighbour. */
export function readBoundaryDepth(space: CellSpace): ReadonlyMap<string, number> {
	return readCellHops(
		space,
		space.cells.filter(onBoundary).map(({ id }) => id)
	);
}

/** Frontage sides of all cells as plan segments in meters. */
export function readFrontageSegments(space: CellSpace): readonly (readonly [Vec2, Vec2])[] {
	return space.cells.flatMap(({ quad, sides }) =>
		sides.flatMap(({ frontage }, i) =>
			frontage ? [[quad[i], quad[(i + 1) % quad.length]] as const] : []
		)
	);
}

/** Plan distance in meters from a cell's centre to the nearest frontage side; infinite without one. */
export function measureFrontageDistance(
	cell: FineCell,
	segments: readonly (readonly [Vec2, Vec2])[]
): number {
	const centre = cellCenter(cell);
	return Math.min(Infinity, ...segments.map(([a, b]) => measurePointSegmentDistance(centre, a, b)));
}

/** The first entrance path’s cell and the index of its frontage side, if present. */
export function readEntranceSide(
	space: CellSpace,
	entrances: readonly (readonly string[])[]
): { cell: FineCell; index: number } | undefined {
	const id = entrances[0]?.[0];
	const cell = space.cells.find((candidate) => candidate.id === id);
	const index = cell?.sides.findIndex(({ frontage }) => frontage) ?? -1;
	if (!cell || index < 0) return undefined;
	return { cell, index };
}

function neighboursIn(space: Map<string, FineCell>, id: string, selected: ReadonlySet<string>) {
	return (space.get(id)?.sides ?? []).flatMap(({ neighbour }) =>
		neighbour && selected.has(neighbour) ? [neighbour] : []
	);
}

/** Connected components of the selected cells, in cell and traversal order. */
export function readCellComponents(space: CellSpace, selected: ReadonlySet<string>): string[][] {
	const byId = new Map(space.cells.map((cell) => [cell.id, cell]));
	const seen = new Set<string>();
	const groups: string[][] = [];
	for (const { id } of space.cells) {
		if (!selected.has(id) || seen.has(id)) continue;
		const group = [id];
		seen.add(id);
		for (let k = 0; k < group.length; k += 1)
			for (const neighbour of neighboursIn(byId, group[k], selected))
				if (!seen.has(neighbour)) {
					seen.add(neighbour);
					group.push(neighbour);
				}
		groups.push(group);
	}
	return groups;
}

/** Vertex average of a fine cell in plan meters. */
export function cellCenter({ quad }: FineCell): Vec2 {
	return readVertexMean(quad);
}

/** True when a cell side opens onto a shared court beyond the parcel. */
export function hasCourtAccess(space: CellSpace): boolean {
	return space.cells.some(({ sides }) => sides.some(({ court }) => court));
}
