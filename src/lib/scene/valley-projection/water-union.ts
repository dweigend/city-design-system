import { defaults } from '../../../config/valley-projection';
import { measurePolygon, type Vec3 } from '../../core/geometry';
const { waterSeamToleranceM, waterUnionAreaEpsilonM2, waterUnionBucketM } = defaults;

type Polygon = readonly Vec3[];
export type WaterFace = Readonly<{ polygon: Polygon; split: boolean }>;

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
type BoundedPolygon = { polygon: Polygon; bounds: Bounds };

// A seam can extend by a tolerance along and perpendicular to an edge.
const seamMargin = 2 * waterSeamToleranceM;

type SeamEdge = {
	x: number;
	y: number;
	z: number;
	endZ: number;
	dx: number;
	dy: number;
	lengthSquared: number;
	crossLimit: number;
	fractionTolerance: number;
};

type SeamFace = BoundedPolygon & { edges: readonly SeamEdge[] };

function seamEdges(polygon: Polygon): SeamEdge[] {
	const edges: SeamEdge[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const [x, y, z] = polygon[i];
		const [endX, endY, endZ] = polygon[(i + 1) % polygon.length];
		const dx = endX - x;
		const dy = endY - y;
		const length = Math.hypot(dx, dy);
		if (!length) continue;
		edges.push({
			x,
			y,
			z,
			endZ,
			dx,
			dy,
			lengthSquared: length ** 2,
			crossLimit: waterSeamToleranceM * length,
			fractionTolerance: waterSeamToleranceM / length
		});
	}
	return edges;
}

function bounds(polygon: Polygon): Bounds {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [x, y] of polygon) {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x);
		maxY = Math.max(maxY, y);
	}
	return { minX, minY, maxX, maxY };
}

function overlaps(a: Bounds, b: Bounds, margin: number) {
	return (
		a.maxX + margin >= b.minX &&
		b.maxX + margin >= a.minX &&
		a.maxY + margin >= b.minY &&
		b.maxY + margin >= a.minY
	);
}

function bins({ minX, minY, maxX, maxY }: Bounds) {
	const result: string[] = [];
	for (
		let x = Math.floor(minX / waterUnionBucketM);
		x <= Math.floor(maxX / waterUnionBucketM);
		x++
	) {
		for (
			let y = Math.floor(minY / waterUnionBucketM);
			y <= Math.floor(maxY / waterUnionBucketM);
			y++
		)
			result.push(`${x},${y}`);
	}
	return result;
}

function candidates<T extends BoundedPolygon>(
	index: ReadonlyMap<string, T[]>,
	keys: readonly string[],
	query: Bounds
) {
	const result = new Set<T>();
	for (const key of keys) {
		for (const item of index.get(key) ?? []) {
			if (overlaps(query, item.bounds, seamMargin)) result.add(item);
		}
	}
	return result;
}

function insert<T>(index: Map<string, T[]>, item: T, keys: readonly string[]) {
	for (const key of keys) {
		const list = index.get(key);
		if (list) list.push(item);
		else index.set(key, [item]);
	}
}

function slice(polygon: Polygon, a: Vec3, b: Vec3, sides: number[]) {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const ax = a[0];
	const ay = a[1];
	let insideCount = 0;
	for (let i = 0; i < polygon.length; i++) {
		const point = polygon[i];
		const side = dx * (point[1] - ay) - dy * (point[0] - ax);
		sides[i] = side;
		if (side >= 0) insideCount++;
	}
	if (insideCount === polygon.length) return undefined;
	if (!insideCount) return null;
	const inside: Vec3[] = [];
	const outside: Vec3[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const next = (i + 1) % polygon.length;
		const start = polygon[i];
		const from = sides[i];
		const to = sides[next];
		(from >= 0 ? inside : outside).push(start);
		if (from >= 0 === to >= 0) continue;
		const end = polygon[next];
		const t = from / (from - to);
		const point: Vec3 = [
			start[0] + (end[0] - start[0]) * t,
			start[1] + (end[1] - start[1]) * t,
			start[2] + (end[2] - start[2]) * t
		];
		inside.push(point);
		outside.push(point);
	}
	return { inside, outside };
}

function subtract(subject: Polygon, cover: Polygon, sides: number[]) {
	let remaining = subject;
	const pieces: Polygon[] = [];
	for (let i = 0; i < cover.length; i++) {
		const a = cover[i];
		const b = cover[(i + 1) % cover.length];
		if (a[0] === b[0] && a[1] === b[1]) continue;
		const section = slice(remaining, a, b, sides);
		if (section === undefined) continue;
		if (section === null) return [subject];
		const { inside, outside } = section;
		if (outside.length >= 3 && measurePolygon(outside).area > waterUnionAreaEpsilonM2)
			pieces.push(outside);
		if (inside.length < 3 || measurePolygon(inside).area <= waterUnionAreaEpsilonM2)
			return [subject];
		remaining = inside;
	}
	return pieces;
}

function seamPoint(point: Vec3, covers: ReadonlySet<SeamFace>): Vec3 {
	const [x, y] = point;
	for (const { bounds, edges } of covers) {
		if (
			x < bounds.minX - seamMargin ||
			x > bounds.maxX + seamMargin ||
			y < bounds.minY - seamMargin ||
			y > bounds.maxY + seamMargin
		)
			continue;
		for (const edge of edges) {
			const u = x - edge.x;
			const v = y - edge.y;
			if (Math.abs(edge.dx * v - edge.dy * u) > edge.crossLimit) continue;
			const t = (u * edge.dx + v * edge.dy) / edge.lengthSquared;
			const tolerance = edge.fractionTolerance;
			if (t < -tolerance || t > 1 + tolerance) continue;
			if (t <= tolerance) return [x, y, edge.z];
			if (t >= 1 - tolerance) return [x, y, edge.endZ];
			return [x, y, edge.z + (edge.endZ - edge.z) * t];
		}
	}
	return point;
}

function hasCollinearVertex(polygon: Polygon): boolean {
	const count = polygon.length;
	for (let i = 0; i < count; i++) {
		const prev = polygon[(i + count - 1) % count];
		const curr = polygon[i];
		const next = polygon[(i + 1) % count];
		const dx = next[0] - prev[0];
		const dy = next[1] - prev[1];
		const length = Math.hypot(dx, dy);
		if (length <= waterSeamToleranceM) continue;
		const cross = Math.abs(dx * (curr[1] - prev[1]) - dy * (curr[0] - prev[0]));
		if (cross <= waterSeamToleranceM * length) return true;
	}
	return false;
}

function joinSeams(piece: Polygon, earlier: ReadonlySet<SeamFace>): WaterFace {
	const polygon: Vec3[] = [];
	for (let i = 0; i < piece.length; i++) {
		const a = piece[i];
		polygon.push(seamPoint(a, earlier));
		const b = piece[(i + 1) % piece.length];
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const length = Math.hypot(dx, dy);
		if (length <= 2 * waterSeamToleranceM) continue;
		const tolerance = waterSeamToleranceM / length;
		const fractions: number[] = [];
		const crossLimit = waterSeamToleranceM * length;
		const squared = length ** 2;
		const edgeBounds = {
			minX: Math.min(a[0], b[0]),
			maxX: Math.max(a[0], b[0]),
			minY: Math.min(a[1], b[1]),
			maxY: Math.max(a[1], b[1])
		};
		for (const { polygon, bounds } of earlier) {
			if (!overlaps(bounds, edgeBounds, seamMargin)) continue;
			for (const p of polygon) {
				const u = p[0] - a[0];
				const v = p[1] - a[1];
				if (Math.abs(dx * v - dy * u) > crossLimit) continue;
				const t = (u * dx + v * dy) / squared;
				if (t > tolerance && t < 1 - tolerance) fractions.push(t);
			}
		}
		let previous = 0;
		for (const t of fractions.sort((a, b) => a - b)) {
			if (t - previous <= tolerance) continue;
			polygon.push(seamPoint([a[0] + dx * t, a[1] + dy * t, a[2] + (b[2] - a[2]) * t], earlier));
			previous = t;
		}
	}
	return { polygon, split: polygon.length !== piece.length || hasCollinearVertex(polygon) };
}

/** Takes convex water polygons in priority order and returns only the area each adds.
 * This keeps reach joins and caps flush without drawing overlapping water faces. */
export function waterUnion() {
	const index = new Map<string, BoundedPolygon[]>();
	const seams = new Map<string, SeamFace[]>();
	const sides: number[] = [];
	return (polygon: Polygon) => {
		if (polygon.length < 3) return [];
		const area = measurePolygon(polygon).area;
		if (Math.abs(area) <= waterUnionAreaEpsilonM2) return [];
		const ordered = area > 0 ? polygon : [...polygon].reverse();
		const box = bounds(ordered);
		const keys = bins(box);
		const covers = candidates(index, keys, box);
		let pieces = [ordered];
		for (const { polygon: cover, bounds } of covers) {
			if (!overlaps(box, bounds, /* Exact arithmetic: subtraction requires actual overlap. */ 0))
				continue;
			const clipped: Polygon[] = [];
			for (const piece of pieces) clipped.push(...subtract(piece, cover, sides));
			pieces = clipped;
			if (!pieces.length) return [];
		}
		const earlier = candidates(seams, keys, box);
		const joined = pieces.map((piece) => joinSeams(piece, earlier));
		insert(index, { polygon: ordered, bounds: box }, keys);
		for (const { polygon } of joined) {
			const box = bounds(polygon);
			insert(seams, { polygon, bounds: box, edges: seamEdges(polygon) }, bins(box));
		}
		return joined;
	};
}
