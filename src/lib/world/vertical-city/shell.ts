import { defaults } from '../../../config/vertical-city';
import { measurePolygon, type Vec2 } from '../../core/geometry';
import { readPortPoint, type Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { FineCell } from '../../domain/cell-space';
import { createStairObject } from '../../domain/movement-network';
import type { TerminalStock } from './occupancy';
import { face } from './face';
import { clip, contains, rectangle, sides } from './polygon';
import type { PortOpening, VerticalSpan } from './types';

type WallRect = readonly [left: number, right: number, bottom: number, top: number];

function subtract([left, right, bottom, top]: WallRect, hole: WallRect): WallRect[] {
	const [l, r, b, t] = hole;
	if (l >= right || r <= left || b >= top || t <= bottom) return [[left, right, bottom, top]];
	return [
		[left, Math.min(l, right), bottom, top],
		[Math.max(r, left), right, bottom, top],
		[Math.max(l, left), Math.min(r, right), bottom, Math.min(b, top)],
		[Math.max(l, left), Math.min(r, right), Math.max(t, bottom), top]
	];
}

function walls(
	cell: FineCell,
	side: number,
	base: number,
	top: number,
	openings: readonly PortOpening[],
	id: string
): Part[] {
	const { frame, length } = face(cell, side, base);
	const cuts = openings.map(({ origin, leftM, rightM, bottomM, topM }): WallRect => {
		const offset =
			(origin[0] - frame.origin[0]) * frame.u[0] + (origin[1] - frame.origin[1]) * frame.u[1];
		return [offset + leftM, offset + rightM, origin[2] + bottomM - base, origin[2] + topM - base];
	});
	const rects = cuts.reduce<WallRect[]>(
		(rects, hole) => rects.flatMap((rect) => subtract(rect, hole)),
		[[-length / 2, length / 2, /* Exact arithmetic: the wall starts at its base. */ 0, top - base]]
	);
	return rects.flatMap(([l, r, b, t], i) => {
		if (r - l <= defaults.toleranceM || t - b <= defaults.toleranceM) return [];
		const points = rectangle(l, r, b, t).map((uv) => readPortPoint(frame, uv));
		return [
			{
				id: encodeKey([id, side, i]),
				slot: 'mass',
				shape: {
					kind: 'mesh',
					positions: points.flat(),
					indices: /* Exact arithmetic: two triangles triangulate a wall rectangle. */ [
						0, 1, 2, 0, 2, 3
					]
				}
			}
		];
	});
}

function floorPolygons(outline: readonly Vec2[], hole?: readonly Vec2[]) {
	if (!hole) return [outline];
	let remainder = [...outline];
	const floor: Vec2[][] = [];
	for (const side of sides(hole)) {
		const outside = clip(remainder, (point) => -side(point));
		remainder = clip(remainder, side);
		if (measurePolygon(outside).area > defaults.toleranceM ** 2) floor.push(outside);
	}
	return floor;
}

function serviceHoles(ports: VerticalSpan['ports'][number][], cell: FineCell, base: number) {
	const radius = defaults.pipeDiameterM / 2 + defaults.pipeClearanceM;
	return ports.flatMap(({ cellId, access, object }) => {
		if (cellId !== cell.id || access.kind !== 'service') return [];
		const [from, to] = access.riser;
		if (base <= from[2] || base - defaults.deckM >= to[2]) return [];
		const u = object.frame.u;
		const n = object.frame.normal;
		return [
			rectangle(-radius, radius, -radius, radius).map(([x, y]): Vec2 => [
				from[0] + x * u[0] - y * n[0],
				from[1] + x * u[1] - y * n[1]
			])
		];
	});
}

function houseParts(
	stock: TerminalStock,
	spans: readonly VerticalSpan[],
	cuts: PortOpening[]
): Part[] {
	const { space, house, groundZ } = stock.building;
	const parts: Part[] = [];
	const ports = spans
		.flatMap(({ ports }) => ports)
		.filter(({ object }) => object.owner === stock.owner);
	const maxBand = new Map<string, number>();
	const runKey = (cellId: string, side: number) => encodeKey([cellId, side]);
	for (const port of ports) {
		if (port.access.kind !== 'people') continue;
		const key = runKey(port.cellId, port.side);
		maxBand.set(key, Math.max(maxBand.get(key) ?? -Infinity, port.datumIndex));
	}
	const runs = stock.runs.filter(({ cellId, side, to }) => {
		const band = space.storeyElevationsM.indexOf(to[2]) + space.datumIndex;
		return band <= (maxBand.get(runKey(cellId, side)) ?? -Infinity);
	});
	const door = stock.door;
	if (door)
		cuts = [
			...cuts,
			{
				id: 'ground-door',
				owner: stock.owner,
				...door,
				leftM: -defaults.walkingWidthM / 2,
				rightM: defaults.walkingWidthM / 2,
				bottomM: /* Exact arithmetic: the doorway starts at the landing level. */ 0,
				topM: defaults.headroomM
			}
		];
	const entry = stock.entranceLanding;
	if (entry)
		parts.push({
			id: encodeKey([entry.cellId, 'entry-landing']),
			slot: 'mass',
			shape: {
				kind: 'prism',
				polygon: entry.outline,
				base: Math.min(groundZ, space.baseZ - defaults.deckM),
				top: space.baseZ
			}
		});
	for (const [i, cell] of space.cells.entries()) {
		const { fromStorey, toStorey } = house.cells[i];
		const openings = cuts.filter(({ cellId }) => cell.id === cellId);
		for (let band = fromStorey; band < toStorey; band++) {
			const base = space.storeyElevationsM[band];
			const top = space.storeyElevationsM[band + 1];
			const id = encodeKey([cell.id, space.datumIndex + band]);
			const run = runs.find(
				({ cellId, to }) => cellId === cell.id && Math.abs(to[2] - base) < defaults.toleranceM
			);
			const polygons = serviceHoles(ports, cell, base).reduce<readonly (readonly Vec2[])[]>(
				(polygons, cut) => polygons.flatMap((polygon) => floorPolygons(polygon, cut)),
				floorPolygons(cell.quad, run?.footprint)
			);
			for (const [index, polygon] of polygons.entries())
				parts.push({
					id: encodeKey([id, 'floor', index]),
					slot: 'mass',
					shape: {
						kind: 'prism',
						polygon,
						base: band === 0 ? Math.min(groundZ, base - defaults.deckM) : base - defaults.deckM,
						top: base
					}
				});
			for (const [side, { neighbour }] of cell.sides.entries()) {
				const adjacent = house.cells.find(({ id }) => id === neighbour);
				if (adjacent && adjacent.fromStorey <= band && band < adjacent.toStorey) continue;
				if (entry && band === 0 && neighbour === entry.cellId) {
					const [x, y] = face(cell, side, base).frame.origin;
					if (contains(entry.outline, [[x, y]])) continue;
				}
				parts.push(
					...walls(
						cell,
						side,
						base,
						top,
						openings.filter((cut) => cut.side === side),
						id
					)
				);
			}
			const above = band + 1 === toStorey;
			if (above)
				parts.push({
					id: encodeKey([id, 'roof']),
					slot: 'mass',
					shape: { kind: 'prism', polygon: cell.quad, base: top - defaults.deckM, top }
				});
		}
	}
	const stairs = runs.map(({ id, from, to }) => ({ id, from, to }));
	if (stock.entranceStair) {
		const [from, to] = stock.entranceStair;
		stairs.push({ id: 'entrance-stair', from, to });
	}
	for (const { id, from, to } of stairs) {
		const stair = createStairObject({ id, points: [from, to] }, defaults.coreStairWidthM);
		for (const part of stair.parts)
			parts.push({ ...part, id: encodeKey([id, part.id]), slot: 'mass' });
	}
	return parts.map((part) => ({ ...part, id: encodeKey([stock.owner, part.id]) }));
}

/** Reads world-space shell parts for buildings with committed openings. The shell uses the
 * same floor voids and stair runs at every presentation detail. */
export function readConnectedBuildings(
	stock: readonly TerminalStock[],
	spans: readonly VerticalSpan[],
	openings: readonly PortOpening[]
): ReadonlyMap<string, readonly Part[]> {
	const byOwner = Map.groupBy(openings, ({ owner }) => owner);
	const buildings = new Map<string, readonly Part[]>();
	for (const entry of stock) {
		const cuts = byOwner.get(entry.owner);
		if (!cuts) continue;
		buildings.set(entry.building.space.id, houseParts(entry, spans, cuts));
	}
	return buildings;
}
