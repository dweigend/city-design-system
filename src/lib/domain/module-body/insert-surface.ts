import {
	isPointInsideSimpleRing,
	measurePolygon,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { BodyFaceRef } from './body-model';
import {
	axes,
	contains,
	epsilon,
	planeAt,
	planeAxes,
	sides,
	xyz,
	type Axis,
	type BoxFace,
	type Side
} from './insert-box';

export type Cut = Readonly<{ id: string; box: Bounds3; entry: BoxFace }>;
export type BoxMaterial = Readonly<{
	id: string;
	box: Bounds3;
	faces: readonly BoxFace[];
	cuts: readonly Cut[];
	authoredBy?: string;
}>;
export type SinkFace = Readonly<{
	id: BodyFaceRef;
	source: BodyFaceRef;
	cut: string | null;
	role: 'exterior' | 'pocket';
	outerM: readonly Vec3[];
	holesM: readonly (readonly Vec3[])[];
	trianglesM: readonly (readonly [Vec3, Vec3, Vec3])[];
}>;
type Plane = Readonly<{ at: number; key: string; cut?: string }>;
type Grid = readonly (readonly Plane[])[];
type Tile = readonly [Vec2, Vec2, Vec2, Vec2];
type Group = { source: string; cut: string | null; tiles: Tile[] };

const key = (point: Vec2) => point.join(',');
const midpoint = /* Exact arithmetic: midpoint weight. */ 0.5;

function readPlanes(material: BoxMaterial, blockers: readonly BoxMaterial[], axis: Axis) {
	const candidates: Plane[] = [];
	for (const body of [material, ...blockers]) {
		for (const side of sides) {
			const source = body.faces.filter((face) => face.axis === axis && face.side === side);
			candidates.push({
				at: planeAt(body.box, axis, side),
				key: encodeKey([body.id, ...source.map(({ patch }) => patch.id).sort()]),
				cut: body.authoredBy
			});
			for (const face of body.faces) {
				if (face.axis === axis) continue;
				candidates.push({
					at: planeAt(face.bounds, axis, side),
					key: encodeKey([body.id, face.patch.id, String(axis), String(side)])
				});
			}
			for (const { id, box } of body.cuts)
				candidates.push({
					at: planeAt(box, axis, side),
					key: encodeKey([id, 'cut-plane', String(axis), String(side)]),
					cut: id
				});
		}
	}
	const planes: Plane[] = [];
	for (const plane of candidates.sort((a, b) => a.at - b.at)) {
		const last = planes.at(-1);
		if (!last || plane.at - last.at > epsilon) planes.push(plane);
		// Prefer the earlier material's exact coordinate while resolving a stable tie on identity.
		else if (
			(!last.cut && plane.cut) ||
			(Boolean(last.cut) === Boolean(plane.cut) && plane.key < last.key)
		)
			planes[planes.length - 1] = { ...plane, at: last.at };
	}
	return planes;
}

function materialAt(body: BoxMaterial, point: Vec3) {
	return contains(body.box, point) && !body.cuts.some(({ box }) => contains(box, point));
}

function sourceAt(body: BoxMaterial, axis: Axis, side: Side, at: number, inner: Vec3, outer: Vec3) {
	const cut = body.cuts.find(({ box }) => contains(box, outer));
	if (cut && contains(body.box, outer)) return { source: cut.entry.patch.id, cut: cut.id };
	const face = body.faces.find(
		(face) =>
			face.axis === axis &&
			face.side === side &&
			Math.abs(at - face.ring[0][axis]) <= epsilon &&
			axes.every(
				(i) => i === axis || (face.bounds.min[i] < inner[i] && inner[i] < face.bounds.max[i])
			)
	);
	if (!face) throw new RangeError('Cannot resolve box face provenance');
	return { source: face.patch.id, cut: null };
}

function readTiles(
	body: BoxMaterial,
	blockers: readonly BoxMaterial[],
	grid: Grid,
	axis: Axis,
	side: Side,
	index: number
) {
	const groups = new Map<string, Group>();
	const [u, v] = planeAxes(axis, side);
	const at = grid[axis][index].at;
	const innerAt = (at + (grid[axis][index - side]?.at ?? at - side)) * midpoint;
	const outerAt = (at + (grid[axis][index + side]?.at ?? at + side)) * midpoint;
	for (let i = 1; i < grid[u].length; i++) {
		for (let j = 1; j < grid[v].length; j++) {
			const a = (grid[u][i - 1].at + grid[u][i].at) * midpoint;
			const b = (grid[v][j - 1].at + grid[v][j].at) * midpoint;
			const sample = (depth: number) => xyz((k) => (k === axis ? depth : k === u ? a : b));
			const inner = sample(innerAt);
			const outer = sample(outerAt);
			if (
				!materialAt(body, inner) ||
				materialAt(body, outer) ||
				blockers.some((peer) => materialAt(peer, outer))
			)
				continue;
			const tag = sourceAt(body, axis, side, at, inner, outer);
			const id = encodeKey([tag.source, tag.cut ?? '']);
			const group = groups.get(id) ?? { ...tag, tiles: [] };
			group.tiles.push([
				[i - 1, j - 1],
				[i, j - 1],
				[i, j],
				[i - 1, j]
			]);
			groups.set(id, group);
		}
	}
	return [...groups.values()];
}

type Edge = Readonly<{ from: Vec2; to: Vec2 }>;
function readRings(tiles: readonly Tile[]) {
	const edges = new Map<string, Edge>();
	for (const tile of tiles) {
		for (const [i, from] of tile.entries()) {
			const to = tile[(i + 1) % tile.length];
			if (!edges.delete(encodeKey([key(to), key(from)])))
				edges.set(encodeKey([key(from), key(to)]), { from, to });
		}
	}
	const next = Map.groupBy(edges.values(), ({ from }) => key(from));
	const remaining = new Set(edges.values());
	const rings: Vec2[][] = [];
	for (const start of edges.values()) {
		if (!remaining.has(start)) continue;
		const ring: Vec2[] = [];
		let edge = start;
		do {
			ring.push(edge.from);
			remaining.delete(edge);
			const candidates = next
				.get(key(edge.to))
				?.filter((value) => remaining.has(value) || value === start);
			// A corner shared diagonally by two tiles closes each material loop on its left.
			const turn = ({ to }: Edge) =>
				(edge.to[0] - edge.from[0]) * (to[1] - edge.to[1]) -
				(edge.to[1] - edge.from[1]) * (to[0] - edge.to[0]);
			const following = candidates?.sort((a, b) => turn(b) - turn(a))[0];
			if (!following) throw new RangeError('Open box surface boundary');
			edge = following;
		} while (edge !== start);
		rings.push(
			ring.filter((_, i) => {
				const before = ring.at(i - 1) as Vec2;
				const after = ring[(i + 1) % ring.length];
				return before[0] !== after[0] && before[1] !== after[1];
			})
		);
	}
	return rings;
}

function edgeCycle(ring: readonly Vec2[], grid: Grid, u: Axis, v: Axis) {
	const planes = ring.map(([x, y], i) => {
		const [a, b] = ring[(i + 1) % ring.length];
		const plane = x === a ? grid[u][x] : grid[v][y];
		return { plane, direction: `${x === a ? 'v' : 'u'}${Math.sign(a - x || b - y)}` };
	});
	const rotations = planes.map((_, i) =>
		[...planes.slice(i), ...planes.slice(0, i)].flatMap(({ plane, direction }) => [
			plane.key,
			direction
		])
	);
	const ordered = rotations.map((keys) => ({ keys, sort: JSON.stringify(keys) }));
	ordered.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
	return {
		keys: ordered[0].keys,
		cuts: planes.flatMap(({ plane }) => (plane.cut ? [plane.cut] : []))
	};
}

/** Emits only material-to-air boundaries. A coplanar region owns its outer loop and hole loops. */
export function readBoxSurface(
	body: BoxMaterial,
	blockers: readonly BoxMaterial[] = []
): SinkFace[] {
	const grid = axes.map((axis) => readPlanes(body, blockers, axis));
	const ids = new Set<string>();
	return axes.flatMap((axis) =>
		sides.flatMap((side) =>
			grid[axis].flatMap(({ at }, index) => {
				const [u, v] = planeAxes(axis, side);
				const project = ([x, y]: Vec2): Vec2 => [grid[u][x].at, grid[v][y].at];
				const point = (p: Vec2) => {
					const [x, y] = project(p);
					return xyz((i) => (i === axis ? at : i === u ? x : y));
				};
				return readTiles(body, blockers, grid, axis, side, index).flatMap(
					({ source, cut, tiles }) => {
						const rings = Map.groupBy(readRings(tiles), (ring) =>
							Math.sign(measurePolygon(ring).area)
						);
						const original = body.faces.find(({ patch }) => patch.id === source);
						return (rings.get(/* Exact arithmetic: positive signed area is CCW. */ 1) ?? []).map(
							(outer): SinkFace => {
								const holes = (
									rings.get(/* Exact arithmetic: negative signed area is CW. */ -1) ?? []
								).filter((hole) => isPointInsideSimpleRing(hole[0], outer));
								const outerM = outer.map(point);
								const unchanged =
									!cut &&
									!holes.length &&
									original &&
									outerM.length === original.ring.length &&
									outerM.every((a) =>
										original.ring.some((b) => axes.every((i) => Math.abs(a[i] - b[i]) <= epsilon))
									);
								const outerCycle = edgeCycle(outer, grid, u, v);
								const holeCycles = holes.map((ring) => edgeCycle(ring, grid, u, v));
								const cuttingEdges = new Set([
									...outerCycle.cuts,
									...holeCycles.flatMap(({ cuts }) => cuts)
								]);
								const cuttingIds = [
									...blockers.flatMap(({ authoredBy }) => (authoredBy ? [authoredBy] : [])),
									...body.cuts.map(({ id }) => id)
								];
								const writingCut = cut ?? cuttingIds.findLast((id) => cuttingEdges.has(id)) ?? null;
								const face = unchanged
									? source
									: encodeKey([
											source,
											writingCut ?? '',
											grid[axis][index].key,
											String(side),
											...outerCycle.keys,
											'holes',
											...holeCycles.map(({ keys }) => encodeKey(keys)).sort()
										]);
								if (ids.has(face)) throw new RangeError('Ambiguous remnant face provenance');
								ids.add(face);
								return {
									id: { body: body.id, face },
									source: { body: body.id, face: source },
									cut: unchanged ? null : writingCut,
									role: cut ? 'pocket' : 'exterior',
									outerM: unchanged ? original.ring : outerM,
									holesM: holes.map((ring) => ring.map(point)),
									trianglesM: tiles.flatMap(([a, b, c, d]) => {
										const center: Vec2 = [(a[0] + c[0]) * midpoint, (a[1] + c[1]) * midpoint];
										if (
											!isPointInsideSimpleRing(center, outer) ||
											holes.some((hole) => isPointInsideSimpleRing(center, hole))
										)
											return [];
										const [p, q, r, s] = [a, b, c, d].map(point);
										return [[p, q, r] as const, [p, r, s] as const];
									})
								};
							}
						);
					}
				);
			})
		)
	);
}
