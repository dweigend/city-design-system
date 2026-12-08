import { defaults } from '../../../config/vertical-city';
import type { FineCell } from '../../domain/cell-space';
import { face } from './face';

type BodyBands = Readonly<{ fromStorey: number; toStorey: number }>;

export type WallContact = BodyBands &
	Readonly<{
		neighbour: string;
		leftM: number;
		rightM: number;
	}>;

function contactsOnSide(
	cell: FineCell,
	side: number,
	cells: readonly FineCell[],
	bands: ReadonlyMap<string, BodyBands>
): WallContact[] {
	const { frame, length } = face(cell, side, 0);
	const [[x, y], [u, v], [nx, ny]] = [frame.origin, frame.u, frame.normal];
	const tolerance = defaults.toleranceM;
	const own = bands.get(cell.id);
	if (!own) return [];
	return cells.flatMap((other) => {
		const peer = bands.get(other.id);
		if (!peer || other.id === cell.id) return [];
		const fromStorey = Math.max(own.fromStorey, peer.fromStorey);
		const toStorey = Math.min(own.toStorey, peer.toStorey);
		if (fromStorey >= toStorey) return [];
		return other.quad.flatMap(([ax, ay], index) => {
			const [bx, by] = other.quad[(index + 1) % other.quad.length];
			if (
				Math.abs((ax - x) * nx + (ay - y) * ny) > tolerance ||
				Math.abs((bx - x) * nx + (by - y) * ny) > tolerance
			)
				return [];
			const a = (ax - x) * u + (ay - y) * v;
			const b = (bx - x) * u + (by - y) * v;
			// A counterclockwise neighbor presents the opposite side of the same line.
			const leftM = Math.max(-length / 2, b);
			const rightM = Math.min(length / 2, a);
			if (rightM - leftM <= tolerance) return [];
			return [{ neighbour: other.id, fromStorey, toStorey, leftM, rightM }];
		});
	});
}

export function readPartyWalls(cells: readonly FineCell[], bands: ReadonlyMap<string, BodyBands>) {
	return new Map(
		cells.map((cell) => [
			cell.id,
			cell.sides.map((_, side) => contactsOnSide(cell, side, cells, bands))
		])
	);
}

/** Checks a face-centered aperture against party walls on the same storey. */
export function touchesPartyWall(
	contacts: readonly WallContact[] | undefined,
	storey: number,
	left: number,
	right: number
) {
	return contacts?.some(
		({ fromStorey, toStorey, leftM, rightM }) =>
			fromStorey <= storey &&
			storey < toStorey &&
			Math.min(right, rightM) - Math.max(left, leftM) > defaults.toleranceM
	);
}
