import type { Vec2 } from '../../../../../../lib/core/geometry';

/** Plan geometry of arm M2: convex hulls, facet simplification, support-line polygons,
 * miter insets, ray depths and convex overlap tests. All rings run counterclockwise. */

const eps = 1e-9;

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Vec2, s: number): Vec2 => [a[0] * s, a[1] * s];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const unit = (a: Vec2): Vec2 => mul(a, 1 / Math.hypot(a[0], a[1]));

export const plan = { sub, add, mul, dot, cross, unit };

/** An axis-aligned plan rectangle. */
export type PlanRect = Readonly<{ min: Vec2; max: Vec2 }>;

export function rectCorners({ min, max }: PlanRect): Vec2[] {
	return [min, [max[0], min[1]], max, [min[0], max[1]]];
}

export function grownRect({ min, max }: PlanRect, by: number): PlanRect {
	return { min: [min[0] - by, min[1] - by], max: [max[0] + by, max[1] + by] };
}

/** Counterclockwise convex hull (monotone chain), collinear points dropped. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (sorted.length < 3) return sorted;
	const turn = (o: Vec2, a: Vec2, b: Vec2) => cross(sub(a, o), sub(b, o));
	const chain = (list: Vec2[]) => {
		const out: Vec2[] = [];
		for (const p of list) {
			while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], p) <= eps) out.pop();
			out.push(p);
		}
		out.pop();
		return out;
	};
	return [...chain(sorted), ...chain([...sorted].reverse())];
}

/** Outward unit normal of the ring edge from `a` to `b` (counterclockwise ring). */
export function edgeNormal(a: Vec2, b: Vec2): Vec2 {
	const d = unit(sub(b, a));
	return [d[1], -d[0]];
}

function lineIntersection(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | undefined {
	const den = cross(d, e);
	if (Math.abs(den) < eps) return undefined;
	return add(p, mul(d, cross(sub(q, p), e) / den));
}

/** Simplifies a convex ring to at most `facets` edges by collapsing, one at a time, the edge
 * whose removal (extending both neighbours to meet) adds the least area. The result still
 * contains the input. */
export function collapseFacets(ring: readonly Vec2[], facets: number): Vec2[] {
	let out = [...ring];
	while (out.length > Math.max(3, facets)) {
		let best = -1;
		let bestArea = Infinity;
		let bestPoint: Vec2 | undefined;
		const n = out.length;
		for (let i = 0; i < n; i++) {
			const [p, a, b, q] = [out[(i - 1 + n) % n], out[i], out[(i + 1) % n], out[(i + 2) % n]];
			const meet = lineIntersection(a, sub(a, p), b, sub(b, q));
			if (!meet || dot(sub(meet, a), sub(a, p)) <= 0) continue;
			const area = Math.abs(cross(sub(b, a), sub(meet, a))) / 2;
			if (area < bestArea) [best, bestArea, bestPoint] = [i, area, meet];
		}
		if (best < 0 || !bestPoint) break;
		const gone = (best + 1) % n;
		const kept = out.flatMap((v, k): Vec2[] => (k === best ? [bestPoint] : k === gone ? [] : [v]));
		out = kept;
	}
	return out;
}

/** The convex polygon bounded by one support line per normal: n · x ≤ max(n · points) + offset.
 * Normals must run counterclockwise; facets a rotation turns inactive are dropped. */
export function supportPolygon(
	normals: readonly Vec2[],
	points: readonly Vec2[],
	offset: number
): Vec2[] {
	let active = [...normals];
	for (;;) {
		const lines = active.map((n) => {
			const reach = Math.max(...points.map((p) => dot(n, p))) + offset;
			return { at: mul(n, reach), dir: [-n[1], n[0]] as Vec2 };
		});
		const ring = lines.map((line, i) => {
			const prev = lines[(i - 1 + lines.length) % lines.length];
			return lineIntersection(prev.at, prev.dir, line.at, line.dir);
		});
		const bad = ring.findIndex((v, i) => {
			const next = ring[(i + 1) % ring.length];
			return !v || !next || dot(sub(next, v), lines[i].dir) <= eps;
		});
		if (bad < 0 || active.length <= 3) return ring.filter((v): v is Vec2 => !!v);
		active = active.filter((_, i) => i !== bad);
	}
}

/** The ring moved inward by `by` along each edge normal, corners mitred. */
export function insetRing(ring: readonly Vec2[], by: number): Vec2[] {
	const n = ring.length;
	return ring.map((v, i) => {
		const prev = ring[(i - 1 + n) % n];
		const next = ring[(i + 1) % n];
		const n0 = edgeNormal(prev, v);
		const n1 = edgeNormal(v, next);
		const meet = lineIntersection(
			sub(prev, mul(n0, by)),
			sub(v, prev),
			sub(v, mul(n1, by)),
			sub(next, v)
		);
		return meet ?? sub(v, mul(n0, by));
	});
}

/** Distance along a ray to the first rectangle it enters, or Infinity. */
export function rayDepth(origin: Vec2, dir: Vec2, rects: readonly PlanRect[]): number {
	let best = Infinity;
	for (const { min, max } of rects) {
		let t0 = -Infinity;
		let t1 = Infinity;
		for (const k of [0, 1] as const) {
			if (Math.abs(dir[k]) < eps) {
				if (origin[k] < min[k] || origin[k] > max[k]) t0 = Infinity;
				continue;
			}
			const a = (min[k] - origin[k]) / dir[k];
			const b = (max[k] - origin[k]) / dir[k];
			t0 = Math.max(t0, Math.min(a, b));
			t1 = Math.min(t1, Math.max(a, b));
		}
		if (t0 <= t1 && t1 >= 0) best = Math.min(best, Math.max(t0, 0));
	}
	return best;
}

/** Whether two convex polygons overlap (separating axis test). */
export function convexOverlap(a: readonly Vec2[], b: readonly Vec2[]): boolean {
	for (const poly of [a, b]) {
		for (let i = 0; i < poly.length; i++) {
			const axis = edgeNormal(poly[i], poly[(i + 1) % poly.length]);
			const span = (ps: readonly Vec2[]) => ps.map((p) => dot(axis, p));
			const [sa, sb] = [span(a), span(b)];
			if (Math.max(...sa) <= Math.min(...sb) + eps || Math.max(...sb) <= Math.min(...sa) + eps)
				return false;
		}
	}
	return true;
}

/** Signed area of a ring (positive counterclockwise). */
export function ringArea(ring: readonly Vec2[]): number {
	let area = 0;
	for (let i = 0; i < ring.length; i++) area += cross(ring[i], ring[(i + 1) % ring.length]);
	return area / 2;
}
