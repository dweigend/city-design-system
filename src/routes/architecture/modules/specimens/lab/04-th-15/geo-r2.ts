import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { readProfile, th15Camera, type Gable, type Rect } from './geo-a';
import type { LabVariant } from './index';

/** Round 2 helpers for lab run 04 (th-15): seamless grid slabs and the roof crossover house. */

type P2 = readonly [number, number];
type Map3 = (u: number, v: number, w: number) => Vec3;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mix = (p: P2, q: P2, s: number): P2 => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];

/** Flat-shaded mesh whose faces are oriented by an explicit outward hint. */
export class Mesh2 {
	readonly positions: number[] = [];
	readonly indices: number[] = [];
	min = [Infinity, Infinity, Infinity];
	max = [-Infinity, -Infinity, -Infinity];

	face(poly: readonly Vec3[], hint: Vec3) {
		const n = [0, 0, 0];
		for (let i = 0; i < poly.length; i++) {
			const p = poly[i];
			const q = poly[(i + 1) % poly.length];
			n[0] += (p[1] - q[1]) * (p[2] + q[2]);
			n[1] += (p[2] - q[2]) * (p[0] + q[0]);
			n[2] += (p[0] - q[0]) * (p[1] + q[1]);
		}
		if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
		const ring = n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] >= 0 ? poly : [...poly].reverse();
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

	get empty() {
		return this.indices.length === 0;
	}

	bounds(): Bounds3 {
		return {
			min: [this.min[0], this.min[1], this.min[2]],
			max: [this.max[0], this.max[1], this.max[2]]
		};
	}

	drawable(
		id: string,
		color: `--${string}`,
		grain?: Readonly<{ amount: number; cellM: number }>
	): Drawable {
		return {
			id,
			color,
			finish: 'matte',
			shape: { kind: 'mesh', positions: this.positions, indices: this.indices },
			...(grain ? { grain } : {})
		};
	}
}

/** Exterior and interior face targets; the same mesh twice gives one colour. */
export type Pair = Readonly<{ ext: Mesh2; int: Mesh2 }>;

function breaks(lo: number, hi: number, values: readonly number[]) {
	const sorted = [lo, hi, ...values.map((v) => Math.min(hi, Math.max(lo, v)))].sort(
		(a, b) => a - b
	);
	const out: number[] = [];
	for (const v of sorted) if (!out.length || v - out[out.length - 1] > 1e-6) out.push(v);
	return out;
}

/** A slab over a (u, v) range with rectangular cuts. Every cell shares the full grid, so
 * coplanar cells weld without seams; side faces appear only on the kept region's border. */
export function gridSlab(
	p: Pair,
	at: Map3,
	range: Rect,
	cuts: readonly Rect[],
	opts: {
		skipV0?: boolean;
		skipV1?: boolean;
		innerExt?: boolean;
		/** Routes a cell's outer face to the interior colour where the predicate holds. */
		outerInt?: (u: number, v: number) => boolean;
		splitU?: readonly number[];
	} = {}
) {
	const us = breaks(range.a0, range.a1, [
		...cuts.flatMap((c) => [c.a0, c.a1]),
		...(opts.splitU ?? [])
	]);
	const vs = breaks(
		range.b0,
		range.b1,
		cuts.flatMap((c) => [c.b0, c.b1])
	);
	const kept = (i: number, j: number) => {
		if (i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1) return false;
		const um = (us[i] + us[i + 1]) / 2;
		const vm = (vs[j] + vs[j + 1]) / 2;
		return !cuts.some((c) => um > c.a0 && um < c.a1 && vm > c.b0 && vm < c.b1);
	};
	const lastJ = vs.length - 2;
	for (let i = 0; i < us.length - 1; i++)
		for (let j = 0; j < vs.length - 1; j++) {
			if (!kept(i, j)) continue;
			const [u0, u1, v0, v1] = [us[i], us[i + 1], vs[j], vs[j + 1]];
			const um = (u0 + u1) / 2;
			const vm = (v0 + v1) / 2;
			const quad = (w: number) => [at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)];
			const c0 = at(um, vm, 0);
			const c1 = at(um, vm, 1);
			(opts.outerInt?.(um, vm) ? p.int : p.ext).face(quad(0), sub(c0, c1));
			(opts.innerExt ? p.ext : p.int).face(quad(1), sub(c1, c0));
			const cm = at(um, vm, 0.5);
			const side = (a: [number, number], b: [number, number]) => {
				const poly = [at(a[0], a[1], 0), at(b[0], b[1], 0), at(b[0], b[1], 1), at(a[0], a[1], 1)];
				const mid = at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.5);
				p.ext.face(poly, sub(mid, cm));
			};
			if (!kept(i - 1, j)) side([u0, v0], [u0, v1]);
			if (!kept(i + 1, j)) side([u1, v0], [u1, v1]);
			if (!kept(i, j - 1) && !(j === 0 && opts.skipV0)) side([u0, v0], [u1, v0]);
			if (!kept(i, j + 1) && !(j === lastJ && opts.skipV1)) side([u0, v1], [u1, v1]);
		}
}

/** A roof slope from its eave (s = 0) to the ridge (s = 1) along Y. */
export function roofSlab(
	p: Pair,
	outer: readonly [P2, P2],
	inner: readonly [P2, P2],
	y0: number,
	y1: number,
	cuts: readonly Rect[] = [],
	opts: { skipV0?: boolean; from?: number } = {}
) {
	const at: Map3 = (y, s, w) => {
		const [x, z] = mix(mix(outer[0], outer[1], s), mix(inner[0], inner[1], s), w);
		return [x, y, z];
	};
	gridSlab(p, at, { a0: y0, a1: y1, b0: opts.from ?? 0, b1: 1 }, cuts, { skipV0: opts.skipV0 });
}

/** A long wall from outer x0 to inner x1 whose top is mitered to the roof slope. */
export function wallSlab(
	p: Pair,
	x0: number,
	x1: number,
	outerTop: number,
	innerTop: number,
	y0: number,
	y1: number,
	openings: readonly Rect[] = [],
	opts: { outerInt?: (u: number, v: number) => boolean; splitU?: readonly number[] } = {}
) {
	const top = Math.min(outerTop, innerTop);
	const at: Map3 = (y, z, w) => [
		x0 + (x1 - x0) * w,
		y,
		z >= top - 1e-9 ? outerTop + (innerTop - outerTop) * w : z
	];
	gridSlab(p, at, { a0: y0, a1: y1, b0: 0, b1: top }, openings, opts);
}

/** A flat floor plate with its top at height h. */
export function floorSlab(
	p: Pair,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	h: number,
	cuts: readonly Rect[] = []
) {
	const at: Map3 = (y, x, w) => [x, y, h * (1 - w)];
	gridSlab(p, at, { a0: y0, a1: y1, b0: x0, b1: x1 }, cuts, { innerExt: true });
}

/** A convex end wall polygon in (x, z) between y0 and y1; the face at yOut is exterior. */
export function endWall(p: Pair, poly: readonly P2[], y0: number, y1: number, yOut: number) {
	const yIn = yOut === y0 ? y1 : y0;
	const dir = Math.sign(yOut - yIn);
	const ring = (y: number) => poly.map(([x, z]): Vec3 => [x, y, z]);
	p.ext.face(ring(yOut), [0, dir, 0]);
	p.int.face(ring(yIn), [0, -dir, 0]);
	const cx = poly.reduce((s, q) => s + q[0], 0) / poly.length;
	const cz = poly.reduce((s, q) => s + q[1], 0) / poly.length;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		p.ext.face(
			[
				[a[0], y0, a[1]],
				[b[0], y0, b[1]],
				[b[0], y1, b[1]],
				[a[0], y1, a[1]]
			],
			[(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz]
		);
	}
}

function lineHit(p0: P2, p1: P2, q0: P2, q1: P2): P2 {
	const d1: P2 = [p1[0] - p0[0], p1[1] - p0[1]];
	const d2: P2 = [q1[0] - q0[0], q1[1] - q0[1]];
	const den = d1[0] * d2[1] - d1[1] * d2[0];
	const s = ((q0[0] - p0[0]) * d2[1] - (q0[1] - p0[1]) * d2[0]) / den;
	return [p0[0] + d1[0] * s, p0[1] + d1[1] * s];
}

/** Parameters of the crossover house: tall gable A on x <= 0 and lower asymmetric gable B whose
 * short left slope crosses over the party wall into A's roof opening. */
export type Crossover = Readonly<{
	t: number;
	a: Readonly<{ width: number; length: number; eave: number; ridge: number }>;
	b: Readonly<{
		y0: number;
		y1: number;
		xR: number;
		xRidge: number;
		ridge: number;
		eave: number;
		leftPitch: number;
		xL: number;
	}>;
	/** A's roof opening along Y and its upper edge as slope share. */
	opening: Readonly<{ y0: number; y1: number; sTop: number; sDrop?: number }>;
	/** B's roof is whole up to notchY; behind it the hole runs to A's back and left of xCut. */
	notchY: number;
	xCut: number;
	door: Rect;
	windows: readonly Rect[];
	floor: number;
	/** Fold B's front left slope flush out of the lip of A's opening (one continuous shell). */
	fold?: boolean;
	colors: Readonly<{ ext: `--${string}`; int?: `--${string}` }>;
	grain?: Readonly<{ amount: number; cellM: number }>;
}>;

export function buildCrossover(id: string, c: Crossover) {
	const { t } = c;
	const ext = new Mesh2();
	const int = c.colors.int ? new Mesh2() : ext;
	const p: Pair = { ext, int };
	const LA = c.a.length;
	const A: Gable = {
		xL: -c.a.width,
		xR: 0,
		xRidge: -c.a.width / 2,
		eaveL: c.a.eave,
		eaveR: c.a.eave,
		ridge: c.a.ridge,
		y0: 0,
		y1: LA,
		t
	};
	const eaveBL = c.b.ridge - c.b.leftPitch * (c.b.xRidge - c.b.xL);
	const B: Gable = {
		xL: c.b.xL,
		xR: c.b.xR,
		xRidge: c.b.xRidge,
		eaveL: eaveBL,
		eaveR: c.b.eave,
		ridge: c.b.ridge,
		y0: c.b.y0,
		y1: c.b.y1,
		t
	};
	const pa = readProfile(A);
	const pb = readProfile(B);

	// Where B's outer left slope meets A's outer right slope: the lip of A's opening.
	const lip = lineHit(pb.oL, pb.apex, pa.oR, pa.apex);
	const sLip = (0 - lip[0]) / (0 - A.xRidge) - (c.opening.sDrop ?? 0);

	// Volume A: walls, slopes, back gable, floor.
	wallSlab(p, A.xL, A.xL + t, A.eaveL, pa.iL[1], 0, LA);
	wallSlab(p, 0, -t, A.eaveR, pa.iR[1], 0, LA, [c.door], {
		outerInt: (y) => y > B.y0,
		splitU: [B.y0]
	});
	roofSlab(p, [pa.oL, pa.apex], [pa.iL, pa.iApex], 0, LA);
	roofSlab(p, [pa.oR, pa.apex], [pa.iR, pa.iApex], 0, LA, [
		{ a0: c.opening.y0, a1: c.opening.y1, b0: sLip, b1: c.opening.sTop }
	]);
	const aInner: P2[] = [[A.xL + t, 0], [-t, 0], pa.iR, pa.iApex, pa.iL];
	endWall(p, aInner, LA - t, LA, LA);
	floorSlab(p, A.xL + t, -t, 0, LA - t, c.floor);

	// Volume B: right flank, right slope with the courtyard notch, rear gable.
	wallSlab(p, B.xR, B.xR - t, B.eaveR, pb.iR[1], B.y0, B.y1, c.windows);
	const sCut = (B.xR - c.xCut) / (B.xR - B.xRidge);
	roofSlab(p, [pb.oR, pb.apex], [pb.iR, pb.iApex], B.y0, B.y1, [
		{ a0: c.notchY, a1: LA, b0: sCut, b1: 1.01 }
	]);
	// Left slope, front part: crosses over the party wall into A's opening.
	if (c.fold) {
		const innerLip = lineHit(pb.iL, pb.iApex, pa.oR, pa.apex);
		roofSlab(p, [lip, pb.apex], [innerLip, pb.iApex], B.y0, c.notchY, [], { skipV0: true });
	} else {
		roofSlab(p, [pb.oL, pb.apex], [pb.iL, pb.iApex], B.y0, c.notchY);
	}
	// Left slope, rear part behind A, closed by its own short flank.
	roofSlab(p, [pb.oL, pb.apex], [pb.iL, pb.iApex], LA, B.y1);
	wallSlab(p, B.xL, B.xL + t, B.eaveL, pb.iL[1], LA, B.y1);
	const bInner: P2[] = [[B.xL + t, 0], [B.xR - t, 0], pb.iR, pb.iApex, pb.iL];
	endWall(p, bInner, B.y1 - t, B.y1, B.y1);
	floorSlab(p, B.xL + t, B.xR - t, B.y0, B.y1 - t, c.floor, [
		{ a0: B.y0 - 1, a1: LA, b0: B.xL, b1: 0 }
	]);

	const drawables: Drawable[] = [ext.drawable(`${id}-ext`, c.colors.ext, c.grain)];
	if (c.colors.int && !int.empty) drawables.push(int.drawable(`${id}-int`, c.colors.int, c.grain));
	const box = ext.bounds();
	const ib = int.empty ? box : int.bounds();
	return {
		drawables,
		focus: {
			min: [Math.min(box.min[0], ib.min[0]), Math.min(box.min[1], ib.min[1]), 0],
			max: [
				Math.max(box.max[0], ib.max[0]),
				Math.max(box.max[1], ib.max[1]),
				Math.max(box.max[2], ib.max[2])
			]
		} satisfies Bounds3
	};
}

export function crossoverVariant(
	id: string,
	title: string,
	c: Crossover,
	camera = th15Camera
): LabVariant {
	return { id, title, camera, build: () => buildCrossover(id, c) };
}
