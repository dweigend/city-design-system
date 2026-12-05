import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** Builder B helpers for th-15 lab variants: convex solids extruded along Y from XZ sections. */

/** A point in the XZ section plane: [x, z]. */
export type P2 = readonly [number, number];
export type Solid = Readonly<{ points: readonly Vec3[]; faces: readonly (readonly number[])[] }>;
/** Removes a band of a section (axis 0 = x, 1 = z) over a Y interval. */
export type Hole = Readonly<{ y0: number; y1: number; axis: 0 | 1; min: number; max: number }>;
/** Outer gable profile: walls at xl and xr, eave height e, ridge height r. */
export type Gable = Readonly<{ xl: number; xr: number; e: number; r: number }>;
export type Part = 'lw' | 'rw' | 'lr' | 'rr';

const FAR = 1e3;
const EPS = 1e-6;

function clipSide(poly: readonly P2[], axis: 0 | 1, bound: number, sign: 1 | -1): P2[] {
	const out: P2[] = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		const da = sign * (a[axis] - bound);
		const db = sign * (b[axis] - bound);
		if (da >= 0) out.push(a);
		if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
			const t = da / (da - db);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return dedupe(out);
}

function dedupe(poly: readonly P2[]): P2[] {
	const out: P2[] = [];
	for (const p of poly) {
		const q = out[out.length - 1];
		if (!q || Math.abs(q[0] - p[0]) > EPS || Math.abs(q[1] - p[1]) > EPS) out.push(p);
	}
	const first = out[0];
	const last = out[out.length - 1];
	if (out.length > 1 && Math.abs(first[0] - last[0]) < EPS && Math.abs(first[1] - last[1]) < EPS)
		out.pop();
	return out;
}

/** Keeps the part of a convex section between min and max along one axis. */
export function clipAxis(poly: readonly P2[], axis: 0 | 1, min: number, max: number): P2[] {
	return clipSide(clipSide(poly, axis, min, 1), axis, max, -1);
}

/** A convex prism from an XZ section between y0 and y1. */
export function prismY(poly: readonly P2[], y0: number, y1: number): Solid {
	const n = poly.length;
	const points: Vec3[] = [
		...poly.map(([x, z]): Vec3 => [x, y0, z]),
		...poly.map(([x, z]): Vec3 => [x, y1, z])
	];
	const faces: number[][] = [
		poly.map((_, i) => i),
		poly.map((_, i) => n + i)
	];
	for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
	return { points, faces };
}

export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid {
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

/** Extrudes a section along Y, splitting it where holes cut bands out of it. */
export function cut(poly: readonly P2[], y0: number, y1: number, holes: readonly Hole[] = []): Solid[] {
	const marks = [y0, y1, ...holes.flatMap((h) => [h.y0, h.y1])]
		.filter((y) => y >= y0 && y <= y1)
		.sort((a, b) => a - b)
		.filter((y, i, all) => i === 0 || y - all[i - 1] > EPS);
	const solids: Solid[] = [];
	for (let i = 0; i + 1 < marks.length; i++) {
		const a = marks[i];
		const b = marks[i + 1];
		let pieces: P2[][] = [dedupe(poly)];
		for (const h of holes) {
			if (h.y0 > a + EPS || h.y1 < b - EPS) continue;
			pieces = pieces.flatMap((p) => [
				clipAxis(p, h.axis, -FAR, h.min),
				clipAxis(p, h.axis, h.max, FAR)
			]);
		}
		for (const p of pieces) if (p.length >= 3) solids.push(prismY(p, a, b));
	}
	return solids;
}

function slope(g: Gable): { tan: number; sec: number; xm: number } {
	const xm = (g.xl + g.xr) / 2;
	const tan = (g.r - g.e) / (xm - g.xl);
	return { tan, sec: Math.sqrt(1 + tan * tan), xm };
}

/** Inner eave corner height at depth d from the outer surface. */
export function cornerZ(g: Gable, d: number): number {
	const { tan, sec } = slope(g);
	return g.e + d * tan - d * sec;
}

export function ridgeZ(g: Gable, d: number): number {
	return g.r - d * slope(g).sec;
}

export function mid(g: Gable): number {
	return (g.xl + g.xr) / 2;
}

/** Section pieces of the shell layer between depths d0 and d1 from the outer surface. */
export function section(g: Gable, d0: number, d1: number): Record<Part, P2[]> {
	const xm = mid(g);
	const cl = (d: number): P2 => [g.xl + d, cornerZ(g, d)];
	const cr = (d: number): P2 => [g.xr - d, cornerZ(g, d)];
	const rg = (d: number): P2 => [xm, ridgeZ(g, d)];
	return {
		lw: [[g.xl + d0, 0], [g.xl + d1, 0], cl(d1), cl(d0)],
		lr: [cl(d0), rg(d0), rg(d1), cl(d1)],
		rr: [rg(d0), cr(d0), cr(d1), rg(d1)],
		rw: [[g.xr - d1, 0], [g.xr - d0, 0], cr(d0), cr(d1)]
	};
}

/** The pentagon inside the shell at depth d, standing on z = 0. */
export function innerProfile(g: Gable, d: number): P2[] {
	return [
		[g.xl + d, 0],
		[g.xr - d, 0],
		[g.xr - d, cornerZ(g, d)],
		[mid(g), ridgeZ(g, d)],
		[g.xl + d, cornerZ(g, d)]
	];
}

/** Only the listed shell parts, each with its own holes. */
export function shell(
	g: Gable,
	y0: number,
	y1: number,
	d0: number,
	d1: number,
	parts: Partial<Record<Part, readonly Hole[]>>
): Solid[] {
	const s = section(g, d0, d1);
	return (Object.keys(parts) as Part[]).flatMap((k) => cut(s[k], y0, y1, parts[k]));
}

function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function mean(points: readonly Vec3[]): Vec3 {
	const s = points.reduce<Vec3>((m, p) => [m[0] + p[0], m[1] + p[1], m[2] + p[2]], [0, 0, 0]);
	return [s[0] / points.length, s[1] / points.length, s[2] / points.length];
}

/** Merges convex solids into one mesh with outward CCW triangles. */
export function mesh(solids: readonly Solid[]): { positions: number[]; indices: number[]; groups: number[] } {
	const positions: number[] = [];
	const indices: number[] = [];
	const groups: number[] = [];
	for (const s of solids) {
		const base = positions.length / 3;
		for (const p of s.points) positions.push(p[0], p[1], p[2]);
		const c = mean(s.points);
		for (const f of s.faces) {
			const fc = mean(f.map((i) => s.points[i]));
			for (let k = 1; k + 1 < f.length; k++) {
				const a = s.points[f[0]];
				const n = cross(sub(s.points[f[k]], a), sub(s.points[f[k + 1]], a));
				const len = Math.hypot(n[0], n[1], n[2]);
				if (len < 1e-9) continue;
				const out = sub(fc, c);
				const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
				indices.push(base + f[0], base + f[flip ? k + 1 : k], base + f[flip ? k : k + 1]);
			}
		}
		groups.push(indices.length);
	}
	return { positions, indices, groups };
}

export function drawable(
	id: string,
	solids: readonly Solid[],
	color: `--${string}`,
	grain?: Readonly<{ amount: number; cellM: number }>
): Drawable {
	const m = mesh(solids);
	return {
		id,
		shape: { kind: 'mesh', positions: m.positions, indices: m.indices },
		color,
		finish: 'matte',
		preserveColor: true,
		creaseAngleRad: 0.35,
		creaseGroups: m.groups,
		...(grain ? { grain } : {})
	};
}

export function bounds(solids: readonly Solid[]): Bounds3 {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (const s of solids)
		for (const p of s.points)
			for (let i = 0; i < 3; i++) {
				min[i] = Math.min(min[i], p[i]);
				max[i] = Math.max(max[i], p[i]);
			}
	return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}

/** B's open front: a tie beam at the inner eave and a right-half gable infill, which leaves an
 * upper-left triangle open under the left roof slope. */
export function frontGable(g: Gable, y: number, depth: number, d: number, beamM: number): Solid[] {
	const cz = cornerZ(g, d);
	const beam = box(g.xl, g.xr - d, y, y + depth, cz - beamM, cz);
	const infill = clipAxis(clipAxis(innerProfile(g, d), 1, cz, FAR), 0, mid(g) - 0.2, FAR);
	return [beam, ...cut(infill, y, y + depth)];
}
