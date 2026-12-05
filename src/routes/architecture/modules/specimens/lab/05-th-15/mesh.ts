import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable, Surface } from '../../../../../../lib/scene/surface';
import { lineZ, MATERIAL, offsetLine, type Point2 } from './dims';

/** How a shell face is exposed: the outer skin, the inner skin, the section face on the front
 * plane, the back cap of a prism, or an edge face (reveal, jamb, cut thickness). */
export type FaceKind = 'outer' | 'inner' | 'front' | 'back' | 'side';

/** One closed solid as indexed triangles with outward winding; `kinds` tags each triangle. */
export type Solid = Readonly<{ positions: number[]; indices: number[]; kinds?: FaceKind[] }>;

/** Extrudes a convex XZ section polygon along Y into a closed solid with outward faces. */
export function prismY(section: readonly Point2[], y0: number, y1: number): Solid {
	const n = section.length;
	const positions = [y0, y1].flatMap((y) => section.flatMap(([x, z]) => [x, y, z]));
	const raw: number[] = [];
	for (let i = 1; i < n - 1; i += 1) raw.push(0, i, i + 1, n, n + i, n + i + 1);
	for (let a = 0; a < n; a += 1) {
		const b = (a + 1) % n;
		raw.push(a, b, b + n, a, b + n, a + n);
	}
	return { positions, indices: orientOutward(positions, raw) };
}

/** An axis-aligned box as a closed solid. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
	return prismY(
		[
			[x0, z0],
			[x1, z0],
			[x1, z1],
			[x0, z1]
		],
		y0,
		y1
	);
}

function orientOutward(positions: readonly number[], raw: readonly number[]): number[] {
	const count = positions.length / 3;
	const c = [0, 1, 2].map((k) => {
		let s = 0;
		for (let i = 0; i < count; i += 1) s += positions[i * 3 + k];
		return s / count;
	});
	const p = (i: number) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
	const out: number[] = [];
	for (let i = 0; i < raw.length; i += 3) {
		const [a, b, d] = [raw[i], raw[i + 1], raw[i + 2]];
		const [pa, pb, pd] = [p(a), p(b), p(d)];
		const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
		const v = [pd[0] - pa[0], pd[1] - pa[1], pd[2] - pa[2]];
		const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
		const toFace = [0, 1, 2].map((k) => (pa[k] + pb[k] + pd[k]) / 3 - c[k]);
		const dot = nrm[0] * toFace[0] + nrm[1] * toFace[1] + nrm[2] * toFace[2];
		if (Math.hypot(...nrm) < 1e-12) continue;
		out.push(...(dot >= 0 ? [a, b, d] : [a, d, b]));
	}
	return out;
}

/** Clips a convex section polygon to the half-plane where `side(p) >= 0`. */
export function clip(poly: readonly Point2[], side: (p: Point2) => number): Point2[] {
	const out: Point2[] = [];
	for (let i = 0; i < poly.length; i += 1) {
		const p = poly[i];
		const q = poly[(i + 1) % poly.length];
		const sp = side(p);
		const sq = side(q);
		if (sp >= 0) out.push(p);
		if (sp * sq < 0) {
			const t = sp / (sp - sq);
			out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	}
	return out;
}

/** Keeps the section part with x between lo and hi. */
export function clipX(poly: readonly Point2[], lo = -Infinity, hi = Infinity): Point2[] {
	return clip(
		clip(poly, ([x]) => x - lo),
		([x]) => hi - x
	);
}

/** The inner (lower) line of a roof slab of thickness `t` under the outer line eave → ridge. */
export function innerLine(eave: Point2, ridge: Point2, t: number): [Point2, Point2] {
	const plus = offsetLine(eave, ridge, t);
	const minus = offsetLine(eave, ridge, -t);
	return lineZ(...plus, ridge[0]) < lineZ(...minus, ridge[0]) ? plus : minus;
}

/** A roof slab section from x = `fromX` to the ridge, with vertical end faces. */
export function slopeSection(
	[eave, ridge]: readonly [Point2, Point2],
	t: number,
	fromX = eave[0]
): Point2[] {
	const inner = innerLine(eave, ridge, t);
	return [
		[fromX, lineZ(eave, ridge, fromX)],
		[ridge[0], ridge[1]],
		[ridge[0], lineZ(...inner, ridge[0])],
		[fromX, lineZ(...inner, fromX)]
	];
}

/** Merges solids into one matte drawable mesh. */
export function toDrawable(id: string, solids: readonly Solid[]): Drawable {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const solid of solids) {
		const base = positions.length / 3;
		positions.push(...solid.positions);
		indices.push(...solid.indices.map((i) => i + base));
	}
	return { ...MATERIAL, id, shape: { kind: 'mesh', positions, indices } };
}

type V3 = readonly [number, number, number];

/** Picks the exposure zone of one triangle from its face kind, unit outward normal and centroid. */
export type ZoneOf<Z extends string> = (kind: FaceKind, normal: V3, centroid: V3) => Z;

/** One solid with the rule that zones its triangles. */
export type ZonedSolid<Z extends string> = Readonly<{ solid: Solid; zone: ZoneOf<Z> }>;

function triFrame(p: readonly number[], a: number, b: number, c: number) {
	const at = (i: number, k: number) => p[i * 3 + k];
	const u = [0, 1, 2].map((k) => at(b, k) - at(a, k));
	const v = [0, 1, 2].map((k) => at(c, k) - at(a, k));
	const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
	const l = Math.hypot(n[0], n[1], n[2]);
	const centroid = [0, 1, 2].map((k) => (at(a, k) + at(b, k) + at(c, k)) / 3);
	return {
		normal: [n[0] / l, n[1] / l, n[2] / l] as V3,
		centroid: centroid as unknown as V3
	};
}

/** Splits solids into one drawable per exposure zone, each zone with its own surface, so tone
 * changes fall only on real corners of the shell. Every zone mesh keeps the shared positions. */
export function toZonedDrawables<Z extends string>(
	id: string,
	parts: readonly ZonedSolid<Z>[],
	surfaces: Readonly<Record<Z, Surface>>
): Drawable[] {
	const positions: number[] = [];
	const byZone = new Map<Z, number[]>();
	for (const { solid, zone: zoneOf } of parts) {
		const base = positions.length / 3;
		positions.push(...solid.positions);
		const { indices, kinds } = solid;
		for (let t = 0; t < indices.length; t += 3) {
			const [a, b, c] = [indices[t] + base, indices[t + 1] + base, indices[t + 2] + base];
			const { normal, centroid } = triFrame(positions, a, b, c);
			const zone = zoneOf(kinds?.[t / 3] ?? 'outer', normal, centroid);
			const list = byZone.get(zone) ?? [];
			list.push(a, b, c);
			byZone.set(zone, list);
		}
	}
	return [...byZone].map(([zone, indices]) => ({
		...surfaces[zone],
		id: `${id}-${zone}`,
		shape: { kind: 'mesh', positions, indices }
	}));
}

/** Bounds of all drawable mesh vertices, padded in plan and on top. */
export function readFocus(drawables: readonly Drawable[], pad: number): Bounds3 {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (const { shape } of drawables) {
		if (shape.kind !== 'mesh') continue;
		const p = shape.positions;
		for (let i = 0; i < p.length; i += 3)
			for (let k = 0; k < 3; k += 1) {
				min[k] = Math.min(min[k], p[i + k]);
				max[k] = Math.max(max[k], p[i + k]);
			}
	}
	return {
		min: [min[0] - pad, min[1] - pad, min[2]] as Vec3,
		max: [max[0] + pad, max[1] + pad, max[2] + pad] as Vec3
	};
}
