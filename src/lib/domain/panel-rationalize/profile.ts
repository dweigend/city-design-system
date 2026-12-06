import { isFiniteVector, isSimplePolygon, measurePolygon, type Vec2 } from '../../core/geometry';
import { cross2, dot2 } from './angle';
import type { PanelProfile } from './types';

type Edge = { lengthM: number; direction: Vec2 };

export type Ring = {
	points: readonly Vec2[];
	winding: number;
	edges: readonly Edge[];
	turns: readonly Vec2[];
};

export type Profile = { panel: PanelProfile; boundary: Ring; openings: readonly Ring[] };

export function ringIndex(index: number, size: number) {
	return ((index % size) + size) % size;
}

function readEdge([ax, ay]: Vec2, [bx, by]: Vec2): Edge {
	const x = bx - ax;
	const y = by - ay;
	const lengthM = Math.hypot(x, y);
	return { lengthM, direction: [x / lengthM, y / lengthM] };
}

function readRing(points: readonly Vec2[]): Ring | undefined {
	const { area } = measurePolygon(points);
	if (!Number.isFinite(area) || area === 0) return undefined;
	const winding = Math.sign(area);
	const edges = points.map((point, i) => readEdge(point, points[(i + 1) % points.length]));
	if (edges.some(({ lengthM }) => !Number.isFinite(lengthM) || lengthM === 0)) return undefined;
	const turns = edges.map(({ direction }, i): Vec2 => {
		const previous = edges[ringIndex(i - 1, edges.length)].direction;
		return [dot2(previous, direction), winding * cross2(previous, direction)];
	});
	return { points, winding, edges, turns };
}

function isFiniteRing(points: unknown): points is readonly Vec2[] {
	if (!Array.isArray(points)) return false;
	for (const point of points) if (!isFiniteVector(point, 2)) return false;
	return true;
}

export function readProfile(panel: PanelProfile): Profile | undefined {
	const { boundary, openings = [] } = panel;
	if (!isFiniteRing(boundary)) return undefined;
	const outer = readRing(boundary);
	if (!outer) return undefined;
	const holes: Ring[] = [];
	for (const opening of openings) {
		if (!isFiniteRing(opening)) return undefined;
		const hole = readRing(opening);
		if (!hole) return undefined;
		holes.push(hole);
	}
	if (!isSimplePolygon(boundary, openings)) return undefined;
	return { panel, boundary: outer, openings: holes };
}

function copyRing(points: readonly Vec2[]): Vec2[] {
	return points.map(([x, y]) => [x, y]);
}

export function copyProfile({ id, role, boundary, openings }: PanelProfile): PanelProfile {
	return {
		id,
		boundary: copyRing(boundary),
		...(role === undefined ? {} : { role }),
		...(openings === undefined ? {} : { openings: openings.map(copyRing) })
	};
}
