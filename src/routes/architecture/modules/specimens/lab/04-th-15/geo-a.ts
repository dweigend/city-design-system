import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** Builder A helpers for lab run 04 (th-15): flat-shaded convex solids and gable shells. */

type P2 = readonly [number, number];
export type Rect = Readonly<{ a0: number; a1: number; b0: number; b1: number }>;

const lerp = (p: P2, q: P2, s: number): P2 => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];

function dedupe(points: readonly P2[]): P2[] {
	const out: P2[] = [];
	for (const p of points) {
		const last = out[out.length - 1];
		if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
	}
	const first = out[0];
	const last = out[out.length - 1];
	if (out.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) out.pop();
	return out;
}

/** Flat-shaded mesh with outward winding fixed per face against the solid's centroid. */
export class MeshBuilder {
	readonly positions: number[] = [];
	readonly indices: number[] = [];
	min = [Infinity, Infinity, Infinity];
	max = [-Infinity, -Infinity, -Infinity];

	solid(verts: readonly Vec3[], faces: readonly (readonly number[])[]) {
		const c = [0, 0, 0];
		for (const v of verts) for (let k = 0; k < 3; k++) c[k] += v[k] / verts.length;
		for (const face of faces) this.#face(face.map((i) => verts[i]), c);
	}

	#face(poly: readonly Vec3[], c: readonly number[]) {
		const n = [0, 0, 0];
		const f = [0, 0, 0];
		for (let i = 0; i < poly.length; i++) {
			const p = poly[i];
			const q = poly[(i + 1) % poly.length];
			n[0] += (p[1] - q[1]) * (p[2] + q[2]);
			n[1] += (p[2] - q[2]) * (p[0] + q[0]);
			n[2] += (p[0] - q[0]) * (p[1] + q[1]);
			for (let k = 0; k < 3; k++) f[k] += p[k] / poly.length;
		}
		if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
		const outward = n[0] * (f[0] - c[0]) + n[1] * (f[1] - c[1]) + n[2] * (f[2] - c[2]) >= 0;
		const ring = outward ? poly : [...poly].reverse();
		const base = this.positions.length / 3;
		for (const p of ring) {
			this.positions.push(p[0], p[1], p[2]);
			for (let k = 0; k < 3; k++) {
				this.min[k] = Math.min(this.min[k], p[k]);
				this.max[k] = Math.max(this.max[k], p[k]);
			}
		}
		for (let i = 1; i < ring.length - 1; i++) this.indices.push(base, base + i, base + i + 1);
	}

	/** A convex profile in (x, z) extruded along Y. */
	prismY(profile: readonly P2[], y0: number, y1: number) {
		const p = dedupe(profile);
		if (p.length < 3 || y1 - y0 < 1e-6) return;
		const verts: Vec3[] = [...p.map(([x, z]): Vec3 => [x, y0, z]), ...p.map(([x, z]): Vec3 => [x, y1, z])];
		this.#extruded(verts, p.length);
	}

	/** A convex profile in (y, z) extruded along X. */
	prismX(profile: readonly P2[], x0: number, x1: number) {
		const p = dedupe(profile);
		if (p.length < 3 || x1 - x0 < 1e-6) return;
		const verts: Vec3[] = [...p.map(([y, z]): Vec3 => [x0, y, z]), ...p.map(([y, z]): Vec3 => [x1, y, z])];
		this.#extruded(verts, p.length);
	}

	#extruded(verts: readonly Vec3[], n: number) {
		const faces: number[][] = [
			[...Array(n).keys()],
			[...Array(n).keys()].map((i) => i + n)
		];
		for (let i = 0; i < n; i++) {
			const j = (i + 1) % n;
			faces.push([i, j, j + n, i + n]);
		}
		this.solid(verts, faces);
	}

	box(min: Vec3, max: Vec3) {
		this.prismY(
			[
				[min[0], min[2]],
				[max[0], min[2]],
				[max[0], max[2]],
				[min[0], max[2]]
			],
			min[1],
			max[1]
		);
	}

	bounds(): Bounds3 {
		return { min: [this.min[0], this.min[1], this.min[2]], max: [this.max[0], this.max[1], this.max[2]] };
	}

	drawable(
		id: string,
		color: `--${string}`,
		extra: Partial<Pick<Drawable, 'grain' | 'creaseAngleRad' | 'preserveColor'>> = {}
	): Drawable {
		return {
			id,
			color,
			finish: 'matte',
			shape: { kind: 'mesh', positions: this.positions, indices: this.indices },
			...extra
		};
	}
}

/** Kept sub-rectangles of [a0,a1]×[b0,b1] after removing the cuts, merged into few pieces. */
export function keepRects(range: Rect, cuts: readonly Rect[]): Rect[] {
	const clip = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
	const as = [...new Set([range.a0, range.a1, ...cuts.flatMap((c) => [c.a0, c.a1])])]
		.map((v) => clip(v, range.a0, range.a1))
		.sort((x, y) => x - y);
	const bs = [...new Set([range.b0, range.b1, ...cuts.flatMap((c) => [c.b0, c.b1])])]
		.map((v) => clip(v, range.b0, range.b1))
		.sort((x, y) => x - y);
	const inCut = (a: number, b: number) =>
		cuts.some((c) => a > c.a0 && a < c.a1 && b > c.b0 && b < c.b1);
	const strips: { a0: number; a1: number; spans: [number, number][] }[] = [];
	for (let i = 0; i < as.length - 1; i++) {
		if (as[i + 1] - as[i] < 1e-6) continue;
		const am = (as[i] + as[i + 1]) / 2;
		const spans: [number, number][] = [];
		for (let j = 0; j < bs.length - 1; j++) {
			if (bs[j + 1] - bs[j] < 1e-6) continue;
			if (inCut(am, (bs[j] + bs[j + 1]) / 2)) continue;
			const last = spans[spans.length - 1];
			if (last && Math.abs(last[1] - bs[j]) < 1e-6) last[1] = bs[j + 1];
			else spans.push([bs[j], bs[j + 1]]);
		}
		const prev = strips[strips.length - 1];
		if (prev && JSON.stringify(prev.spans) === JSON.stringify(spans)) prev.a1 = as[i + 1];
		else strips.push({ a0: as[i], a1: as[i + 1], spans });
	}
	return strips.flatMap(({ a0, a1, spans }) => spans.map(([b0, b1]) => ({ a0, a1, b0, b1 })));
}

/** One gable shell along Y. Openings are (y, z) rects on walls; roof cuts are (y, s) rects with
 * s = 0 at the eave and 1 at the ridge. */
export type Gable = Readonly<{
	xL: number;
	xR: number;
	xRidge: number;
	eaveL: number;
	eaveR: number;
	ridge: number;
	y0: number;
	y1: number;
	t: number;
	frontClosed?: boolean;
	backClosed?: boolean;
	floor?: number;
	leftWall?: readonly [number, number] | false;
	rightWall?: readonly [number, number] | false;
	leftOpenings?: readonly Rect[];
	rightOpenings?: readonly Rect[];
	leftRoofCuts?: readonly Rect[];
	rightRoofCuts?: readonly Rect[];
	/** Slope range kept on the left roof; trims a slab that dives into a neighbour. */
	leftRoofFrom?: number;
}>;

function lineThrough(p: P2, q: P2, offset: number) {
	const dx = q[0] - p[0];
	const dz = q[1] - p[1];
	const len = Math.hypot(dx, dz);
	const n: P2 = [-dz / len, dx / len];
	return { n, c: n[0] * p[0] + n[1] * p[1] - offset };
}

function intersect(a: { n: P2; c: number }, b: { n: P2; c: number }): P2 {
	const det = a.n[0] * b.n[1] - a.n[1] * b.n[0];
	return [(a.c * b.n[1] - b.c * a.n[1]) / det, (a.n[0] * b.c - b.n[0] * a.c) / det];
}

const atX = (l: { n: P2; c: number }, x: number): P2 => [x, (l.c - l.n[0] * x) / l.n[1]];

/** Outer and inner profile points of a mitered gable. */
export function readProfile(g: Gable) {
	const oL: P2 = [g.xL, g.eaveL];
	const apex: P2 = [g.xRidge, g.ridge];
	const oR: P2 = [g.xR, g.eaveR];
	const left = lineThrough(oL, apex, g.t);
	const right = lineThrough(apex, oR, g.t);
	return {
		oL,
		apex,
		oR,
		iApex: intersect(left, right),
		iL: atX(left, g.xL + g.t),
		iR: atX(right, g.xR - g.t)
	};
}

function wall(
	mesh: MeshBuilder,
	x0: number,
	x1: number,
	outerX: number,
	outerZ: number,
	innerZ: number,
	ys: readonly [number, number],
	openings: readonly Rect[]
) {
	const zb = Math.min(outerZ, innerZ);
	for (const r of keepRects({ a0: ys[0], a1: ys[1], b0: 0, b1: zb }, openings))
		mesh.box([x0, r.a0, r.b0], [x1, r.a1, r.b1]);
	const zo = outerX === x0 ? [outerZ, innerZ] : [innerZ, outerZ];
	mesh.prismY(
		[
			[x0, zb],
			[x1, zb],
			[x1, zo[1]],
			[x0, zo[0]]
		],
		ys[0],
		ys[1]
	);
}

function slope(
	mesh: MeshBuilder,
	outer: readonly [P2, P2],
	inner: readonly [P2, P2],
	g: Gable,
	cuts: readonly Rect[],
	from = 0
) {
	for (const r of keepRects({ a0: g.y0, a1: g.y1, b0: from, b1: 1 }, cuts))
		mesh.prismY(
			[
				lerp(outer[0], outer[1], r.b0),
				lerp(outer[0], outer[1], r.b1),
				lerp(inner[0], inner[1], r.b1),
				lerp(inner[0], inner[1], r.b0)
			],
			r.a0,
			r.a1
		);
}

/** Adds one hollow mitered gable shell to the mesh. */
export function addGable(mesh: MeshBuilder, g: Gable) {
	const p = readProfile(g);
	const { t } = g;
	const lw = g.leftWall === undefined ? ([g.y0, g.y1] as const) : g.leftWall;
	const rw = g.rightWall === undefined ? ([g.y0, g.y1] as const) : g.rightWall;
	if (lw) wall(mesh, g.xL, g.xL + t, g.xL, g.eaveL, p.iL[1], lw, g.leftOpenings ?? []);
	if (rw) wall(mesh, g.xR - t, g.xR, g.xR, g.eaveR, p.iR[1], rw, g.rightOpenings ?? []);
	slope(mesh, [p.oL, p.apex], [p.iL, p.iApex], g, g.leftRoofCuts ?? [], g.leftRoofFrom);
	slope(mesh, [p.oR, p.apex], [p.iR, p.iApex], g, g.rightRoofCuts ?? []);
	const inner: P2[] = [[g.xL + t, 0], [g.xR - t, 0], p.iR, p.iApex, p.iL];
	if (g.backClosed) mesh.prismY(inner, g.y1 - t, g.y1);
	if (g.frontClosed) mesh.prismY(inner, g.y0, g.y0 + t);
	if (g.floor) mesh.box([g.xL + t, g.y0, 0], [g.xR - t, g.y1, g.floor]);
}

/** A 1.75 m model figure facing -Y, built from boxes. */
export function addFigure(mesh: MeshBuilder, [x, y]: readonly [number, number]) {
	mesh.box([x - 0.17, y - 0.1, 0], [x - 0.03, y + 0.1, 0.85]);
	mesh.box([x + 0.03, y - 0.1, 0], [x + 0.17, y + 0.1, 0.85]);
	mesh.box([x - 0.22, y - 0.13, 0.85], [x + 0.22, y + 0.13, 1.5]);
	mesh.box([x - 0.29, y - 0.07, 0.9], [x - 0.22, y + 0.07, 1.45]);
	mesh.box([x + 0.22, y - 0.07, 0.9], [x + 0.29, y + 0.07, 1.45]);
	mesh.box([x - 0.05, y - 0.05, 1.5], [x + 0.05, y + 0.05, 1.55]);
	mesh.box([x - 0.1, y - 0.11, 1.55], [x + 0.1, y + 0.11, 1.75]);
}

export const th15Camera = {
	bearingRad: 0.76,
	elevationRad: 0.5,
	fill: 0.9,
	zoom: 1.05,
	marginM: 1.2
} as const;
