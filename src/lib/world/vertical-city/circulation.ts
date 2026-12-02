import { defaults } from '../../../config/vertical-city';
import { readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import type { PortFrame } from '../../core/object';
import type { FineCell } from '../../domain/cell-space';
import type { PlacedParcelHouse } from '../house-site';
import { face } from './face';
import { clip, contains, rectangle } from './polygon';

const groundBand = /* Exact arithmetic: initial occupied band. */ 0;
const centerline = /* Exact arithmetic: the origin is on the stair axis. */ 0;
const facePlane = /* Exact arithmetic: zero depth lies on the face plane. */ 0;

export const built = (building: PlacedParcelHouse, cellId: string, band: number) =>
	building.house.cells.some(
		({ id, fromStorey, toStorey }) => id === cellId && fromStorey <= band && band < toStorey
	);

export function groundPaths(
	building: PlacedParcelHouse,
	entry: FineCell,
	start: readonly Vec3[],
	entryLanding?: readonly Vec2[]
) {
	const door = start[start.length - 1];
	const cells = new Map(building.space.cells.map((cell) => [cell.id, cell]));
	const center = (cell: FineCell): Vec3 => [...readVertexMean(cell.quad), door[2]];
	const queue = [entry];
	const routes = new Map<string, readonly Vec3[]>([[entry.id, [...start, center(entry)]]]);
	for (const cell of queue) {
		const route = routes.get(cell.id);
		if (!route) continue;
		for (const [i, { neighbour }] of cell.sides.entries()) {
			const next = neighbour && cells.get(neighbour);
			if (!next || routes.has(next.id) || !built(building, next.id, groundBand)) continue;
			const exit = face(cell, i, door[2]);
			if (exit.length < defaults.coreStairWidthM) continue;
			const crossing = exit.frame.origin;
			if (cell === entry && entryLanding && !contains(entryLanding, [[crossing[0], crossing[1]]]))
				continue;
			routes.set(next.id, [...route, crossing, center(next)]);
			queue.push(next);
		}
	}
	return routes;
}

export function carvedEntrance(building: PlacedParcelHouse, cell: FineCell, frame: PortFrame) {
	const occupation = building.house.cells.find(({ id }) => id === cell.id);
	if (occupation?.role !== 'gate' && occupation?.role !== 'passage') return;
	const base = building.space.baseZ;
	const rise = base - building.laneZ;
	if (
		occupation.role === 'gate' &&
		building.space.storeyElevationsM[occupation.fromStorey] - base <
			defaults.headroomM + defaults.deckM
	)
		return;
	const [x, y] = frame.origin;
	const [nx, ny] = frame.normal;
	const depthAt = ([u, v]: Vec2) => -((u - x) * nx + (v - y) * ny);
	const runM = rise * defaults.coreStairRunRatio;
	const half = defaults.coreStairWidthM / 2;
	const point = (side: number, depth: number): Vec2 => [
		x + frame.u[0] * side - nx * depth,
		y + frame.u[1] * side - ny * depth
	];
	const center = readVertexMean(cell.quad);
	const footprint = rectangle(-half, half, facePlane, runM + defaults.landingDepthM).map(
		([side, depth]) => point(side, depth)
	);
	if (runM > depthAt(center) || !contains(cell.quad, footprint)) return;
	const ground: Vec3 = [x, y, building.laneZ];
	const top: Vec3 = [...point(centerline, runM), base];
	const landing = clip(cell.quad, (point) => depthAt(point) - runM);
	const stair = rise > defaults.toleranceM ? ([ground, top] as const) : undefined;
	return { ground, top, stair, landing };
}
