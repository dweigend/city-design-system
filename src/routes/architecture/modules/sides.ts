import type { Vec2 } from '../../../lib/core/geometry';
import type { FineCell } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';

/** One geometric side of a cell: consecutive collinear ring segments merged, with the
 * `cell.sides` indices they cover, their endpoints and their outward unit normal in plan. */
export type GeometricSide = Readonly<{
	segments: readonly number[];
	from: Vec2;
	to: Vec2;
	outward: Vec2;
}>;

const sub = ([ax, ay]: Vec2, [bx, by]: Vec2): Vec2 => [ax - bx, ay - by];

function unit([x, y]: Vec2): Vec2 {
	const length = Math.hypot(x, y);
	return [x / length, y / length];
}

function direction(cell: FineCell, segment: number) {
	const ring = cell.quad;
	return unit(sub(ring[(segment + 1) % ring.length], ring[segment]));
}

function continues(cell: FineCell, a: number, b: number) {
	const [ax, ay] = direction(cell, a);
	const [bx, by] = direction(cell, b);
	return Math.abs(ax * by - ay * bx) <= defaults.collinearSine && ax * bx + ay * by > 0;
}

/** Merges consecutive collinear segments of a convex counterclockwise cell into geometric
 * sides, in ring order from the first segment that starts a side. */
export function readGeometricSides(cell: FineCell): readonly GeometricSide[] {
	const count = cell.quad.length;
	const start = Array.from({ length: count }, (_, i) => i).find(
		(i) => !continues(cell, (i + count - 1) % count, i)
	);
	if (start === undefined) return [];
	const groups: number[][] = [];
	for (let step = 0; step < count; step++) {
		const segment = (start + step) % count;
		const previous = (segment + count - 1) % count;
		if (step && continues(cell, previous, segment)) groups[groups.length - 1].push(segment);
		else groups.push([segment]);
	}
	return groups.map((segments) => {
		const [dx, dy] = direction(cell, segments[0]);
		const last = segments[segments.length - 1];
		return {
			segments,
			from: cell.quad[segments[0]],
			to: cell.quad[(last + 1) % count],
			outward: [dy, -dx]
		};
	});
}

/** The geometric side most nearly facing away from `side`, if their outward normals are at
 * least `oppositeMinCosine` anti-parallel. The one opposite rule of gangways and cell lines. */
export function readOppositeSide(sides: readonly GeometricSide[], side: number) {
	const [nx, ny] = sides[side].outward;
	let best: number | undefined;
	let lowest = -defaults.oppositeMinCosine;
	for (const [index, { outward }] of sides.entries()) {
		const cosine = nx * outward[0] + ny * outward[1];
		if (index !== side && cosine <= lowest) {
			lowest = cosine;
			best = index;
		}
	}
	return best;
}

/** The single neighbouring cell across a geometric side, or null when it borders the parcel or
 * several cells. */
export function readSideNeighbour(cell: FineCell, side: GeometricSide) {
	const ids = new Set(side.segments.map((segment) => cell.sides[segment].neighbour));
	const [only] = ids;
	return ids.size === 1 ? only : null;
}

/** The geometric side of `cell` that borders `neighbour`, if one does. */
export function readSideToward(sides: readonly GeometricSide[], cell: FineCell, neighbour: string) {
	const index = sides.findIndex(({ segments }) =>
		segments.some((segment) => cell.sides[segment].neighbour === neighbour)
	);
	return index < 0 ? undefined : index;
}
