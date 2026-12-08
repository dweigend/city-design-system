import { defaults } from '../../../config/vertical-city';
import { readVertexMean, type Vec2 } from '../../core/geometry';
import type { FineCell } from '../../domain/cell-space';
import type { PlacedParcelHouse } from '../city-growth';
import { face } from './face';
import { readPartyWalls, touchesPartyWall, type WallContact } from './party-walls';

type BodyBands = Readonly<{ fromStorey: number; toStorey: number }>;

export type OccupiedSpace = Readonly<{
	cells: readonly FineCell[];
	bands: ReadonlyMap<string, BodyBands>;
	partyWalls: ReadonlyMap<string, readonly (readonly WallContact[])[]>;
	entrances: readonly Readonly<{ cell: FineCell; index: number }>[];
}>;

/** Reads the circulation plan directly on the native courtyard bodies. Each boundary segment
 * belongs to that body's real wall, so a connected opening never targets a parcel grid line. */
export function readOccupiedSpace({ build, space, portal }: PlacedParcelHouse): OccupiedSpace {
	const bands = new Map<string, BodyBands>();
	const bodies: FineCell[] = [];
	const { storeyElevationsM } = space;
	for (const { id, footprintM, bounds } of build.geometry.bodies) {
		const fromStorey = storeyElevationsM.findIndex((z) => z >= bounds.min[2] - defaults.toleranceM);
		const toStorey = storeyElevationsM.findLastIndex(
			(z) => z <= bounds.max[2] + defaults.toleranceM
		);
		if (fromStorey < 0 || toStorey <= fromStorey) continue;
		bands.set(id, { fromStorey, toStorey });
		bodies.push({
			id,
			parent: space.id,
			corner: id,
			ear: null,
			quad: footprintM,
			cornerIds: footprintM.map((_, side) => id + '/' + side),
			sides: footprintM.map(() => ({ neighbour: null, edge: null, frontage: false }))
		});
	}

	const partyWalls = readPartyWalls(bodies, bands);
	const cells = bodies.map((cell) => ({
		...cell,
		sides: cell.sides.map((side, index) => ({
			...side,
			neighbour: partyWalls.get(cell.id)?.[index][0]?.neighbour ?? null
		}))
	}));

	const [x, y]: Vec2 = readVertexMean(portal.points);
	const [[a, b], [c, d]] = portal.points;
	const span = Math.hypot(c - a, d - b);
	const outward: Vec2 = [(d - b) / span, (a - c) / span];
	const entrances = cells.flatMap((cell) => {
		if (bands.get(cell.id)?.fromStorey !== 0) return [];
		return cell.sides.flatMap((_, index) => {
			const halfDoor = defaults.walkingWidthM / 2;
			if (touchesPartyWall(partyWalls.get(cell.id)?.[index], 0, -halfDoor, halfDoor)) return [];
			const { frame, length } = face(cell, index, space.baseZ);
			const [east, north] = frame.origin;
			const [nx, ny] = frame.normal;
			const alignment = outward[0] * nx + outward[1] * ny;
			const dx = x - east;
			const dy = y - north;
			if (
				alignment <= 0 ||
				dx * nx + dy * ny < 0 ||
				length < defaults.walkingWidthM + defaults.wallM
			)
				return [];
			return [{ cell, index, alignment, distance: Math.hypot(dx, dy) }];
		});
	});
	entrances.sort((a, b) => b.alignment - a.alignment || a.distance - b.distance);
	return { cells, bands, partyWalls, entrances };
}
