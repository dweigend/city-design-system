import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { readProfile, th15Camera, type Gable, type Rect } from './geo-a';
import { endWall, gridSlab, Mesh2, wallSlab, type Crossover, type Pair } from './geo-r2';
import type { LabVariant } from './index';

/** Round 3 helpers for lab run 04 (th-15): the crossover house with per-face colour routing, so
 * cavities darken with depth and the courtyard and clerestory read as light. */

type P2 = readonly [number, number];
type Token = `--${string}`;
type Stroke = NonNullable<Drawable['stroke']>;

const mix = (p: P2, q: P2, s: number): P2 => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];

class Bins {
	readonly meshes = new Map<Token, Mesh2>();
	get(token: Token) {
		let m = this.meshes.get(token);
		if (!m) this.meshes.set(token, (m = new Mesh2()));
		return m;
	}
}

/** A mesh target that sends each face to a colour bin by its centroid and outward hint. */
class Routed extends Mesh2 {
	constructor(
		readonly bins: Bins,
		readonly fallback: Token,
		readonly pick: (c: Vec3, hint: Vec3) => Token | undefined
	) {
		super();
	}
	override face(poly: readonly Vec3[], hint: Vec3) {
		const c = [0, 0, 0];
		for (const p of poly) for (let k = 0; k < 3; k++) c[k] += p[k] / poly.length;
		this.bins.get(this.pick([c[0], c[1], c[2]], hint) ?? this.fallback).face(poly, hint);
	}
}

/** Y bands of A's hollow, front to back: [edge, token]; the last token runs to the back. */
export type Bands = readonly (readonly [number, Token])[];

export type Crossover3 = Crossover &
	Readonly<{
		aBands: Bands;
		/** Tokens of B's front porch: floor, walls, doorway reveal. */
		porch: Readonly<{ floor: Token; wall: Token; deep: Token; door: Token }>;
		skylight: Token;
		/** Courtyard behind the notch: cut floor shows ground, faces read light. */
		court: Token;
		/** Opens A's roof down to the wall top under B's front-left slope. */
		clerestory?: boolean;
		/** Sunlit patch on A's left wall and floor under the skylight. */
		sun?: Token;
		/** Removes B's flank behind A, keeps only a slender ridge rim of its left slope. */
		rearLeftOpen?: number;
		/** Through-void window in A's left wall, (y, z). */
		leftWindow?: Rect;
		strokes?: Readonly<{ ext?: Stroke; int?: Stroke }>;
	}>;

function lineZ(p: P2, q: P2, x: number) {
	return p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]);
}

function roofSlab3(
	p: Pair,
	outer: readonly [P2, P2],
	inner: readonly [P2, P2],
	y0: number,
	y1: number,
	cuts: readonly Rect[],
	splitU: readonly number[],
	opts: { skipV0?: boolean; from?: number } = {}
) {
	const at = (y: number, s: number, w: number): Vec3 => {
		const [x, z] = mix(mix(outer[0], outer[1], s), mix(inner[0], inner[1], s), w);
		return [x, y, z];
	};
	gridSlab(p, at, { a0: y0, a1: y1, b0: opts.from ?? 0, b1: 1 }, cuts, {
		skipV0: opts.skipV0,
		splitU
	});
}

function floorSlab3(
	p: Pair,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	h: number,
	cuts: readonly Rect[],
	splitU: readonly number[]
) {
	const at = (y: number, x: number, w: number): Vec3 => [x, y, h * (1 - w)];
	gridSlab(p, at, { a0: y0, a1: y1, b0: x0, b1: x1 }, cuts, { innerExt: true, splitU });
}

function lineHit(p0: P2, p1: P2, q0: P2, q1: P2): P2 {
	const d1: P2 = [p1[0] - p0[0], p1[1] - p0[1]];
	const d2: P2 = [q1[0] - q0[0], q1[1] - q0[1]];
	const den = d1[0] * d2[1] - d1[1] * d2[0];
	const s = ((q0[0] - p0[0]) * d2[1] - (q0[1] - p0[1]) * d2[0]) / den;
	return [p0[0] + d1[0] * s, p0[1] + d1[1] * s];
}

export function buildCrossover3(id: string, c: Crossover3) {
	const { t } = c;
	const e = 0.02;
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
	const lip = lineHit(pb.oL, pb.apex, pa.oR, pa.apex);
	const sLip = (0 - lip[0]) / (0 - A.xRidge) - (c.opening.sDrop ?? 0);

	const innerA = (x: number) =>
		Math.min(lineZ(pa.iL, pa.iApex, x), lineZ(pa.iApex, pa.iR, x));
	const outerA = (x: number) => Math.min(lineZ(pa.oL, pa.apex, x), lineZ(pa.apex, pa.oR, x));
	const band = (y: number) => {
		let tok = c.aBands[0][1];
		for (const [edge, token] of c.aBands) if (y >= edge) tok = token;
		return tok;
	};
	const inAHollow = (q: Vec3) =>
		q[0] > A.xL + t - e && q[0] < -t + e && q[1] < LA - t + e && q[2] < innerA(q[0]) + e;
	const inSkylight = (q: Vec3) =>
		q[0] > A.xL &&
		q[0] < e &&
		q[1] > c.opening.y0 - e &&
		q[1] < c.opening.y1 + e &&
		q[2] > innerA(q[0]) - e &&
		q[2] < outerA(q[0]) + e;
	const inCourt = (q: Vec3) =>
		q[0] > -t - e && q[0] < c.xCut + e && q[1] > c.notchY - e && q[1] < LA + e && q[2] < B.eaveR;
	const inPorch = (q: Vec3) =>
		q[0] > -e && q[0] < B.xR - t + e && q[1] > B.y0 - e && q[1] < c.notchY + e && q[2] < B.eaveR;
	const inDoor = (q: Vec3) =>
		q[0] > -t - e &&
		q[0] < e &&
		q[1] > c.door.a0 - e &&
		q[1] < c.door.a1 + e &&
		q[2] < c.door.b1 + e;
	const inBRear = (q: Vec3) => q[0] > -t - e && q[1] > c.notchY - e && q[2] < B.eaveR + 1;
	const sunY = [c.opening.y0 + 0.8, c.opening.y1 + 2.2];
	const inSun = (q: Vec3) =>
		!!c.sun &&
		q[1] > sunY[0] &&
		q[1] < sunY[1] &&
		q[0] < A.xL + t + 1.6 &&
		q[2] < A.eaveL;

	const pickExt = (q: Vec3, hint: Vec3): Token | undefined => {
		if (inDoor(q) && Math.abs(hint[0]) < 0.5 * Math.hypot(...hint)) return c.porch.door;
		if (inSun(q) && inAHollow(q)) return c.sun;
		if (inAHollow(q)) return band(q[1]);
		if (inSkylight(q) && Math.abs(hint[1]) > 0.7 * Math.hypot(...hint)) return c.skylight;
		if (inCourt(q) && q[2] < c.floor + e) return undefined;
		if (inCourt(q)) return c.court;
		if (inPorch(q) && q[2] < c.floor + e && hint[2] >= 0) return c.porch.floor;
		return undefined;
	};
	const pickInt = (q: Vec3): Token | undefined => {
		if (inSun(q) && inAHollow(q)) return c.sun;
		if (inAHollow(q)) return band(q[1]);
		if (inSkylight(q)) return c.skylight;
		if (inCourt(q)) return c.court;
		if (inPorch(q)) return q[1] < B.y0 + 2.2 ? c.porch.wall : c.porch.deep;
		if (inBRear(q)) return c.court;
		return undefined;
	};

	const bins = new Bins();
	const intDefault: Token = c.colors.int ?? c.colors.ext;
	const p: Pair = {
		ext: new Routed(bins, c.colors.ext, pickExt),
		int: new Routed(bins, intDefault, pickInt)
	};
	const splits = [...c.aBands.map(([edge]) => edge), sunY[0], sunY[1], B.y0, c.notchY];

	// Volume A.
	const leftOpenings = c.leftWindow ? [c.leftWindow] : [];
	wallSlab(p, A.xL, A.xL + t, A.eaveL, pa.iL[1], 0, LA, leftOpenings, { splitU: splits });
	wallSlab(p, 0, -t, A.eaveR, pa.iR[1], 0, LA, [c.door], {
		outerInt: (y) => y > B.y0,
		splitU: splits
	});
	roofSlab3(p, [pa.oL, pa.apex], [pa.iL, pa.iApex], 0, LA, [], splits);
	const sOpen = c.clerestory ? 0 : sLip;
	roofSlab3(
		p,
		[pa.oR, pa.apex],
		[pa.iR, pa.iApex],
		0,
		LA,
		[{ a0: c.opening.y0, a1: c.opening.y1, b0: sOpen, b1: c.opening.sTop }],
		splits
	);
	const aInner: P2[] = [[A.xL + t, 0], [-t, 0], pa.iR, pa.iApex, pa.iL];
	endWall(p, aInner, LA - t, LA, LA);
	floorSlab3(p, A.xL + t, -t, 0, LA - t, c.floor, [], splits);

	// Volume B.
	wallSlab(p, B.xR, B.xR - t, B.eaveR, pb.iR[1], B.y0, B.y1, c.windows, { splitU: splits });
	const sCut = (B.xR - c.xCut) / (B.xR - B.xRidge);
	roofSlab3(
		p,
		[pb.oR, pb.apex],
		[pb.iR, pb.iApex],
		B.y0,
		B.y1,
		[{ a0: c.notchY, a1: LA, b0: sCut, b1: 1.01 }],
		splits
	);
	if (c.fold) {
		const innerLip = lineHit(pb.iL, pb.iApex, pa.oR, pa.apex);
		roofSlab3(p, [lip, pb.apex], [innerLip, pb.iApex], B.y0, c.notchY, [], splits, {
			skipV0: true
		});
	} else {
		roofSlab3(p, [pb.oL, pb.apex], [pb.iL, pb.iApex], B.y0, c.notchY, [], splits);
	}
	if (c.rearLeftOpen !== undefined) {
		roofSlab3(p, [pb.oL, pb.apex], [pb.iL, pb.iApex], LA, B.y1, [], splits, {
			from: c.rearLeftOpen
		});
	} else {
		roofSlab3(p, [pb.oL, pb.apex], [pb.iL, pb.iApex], LA, B.y1, [], splits);
		wallSlab(p, B.xL, B.xL + t, B.eaveL, pb.iL[1], LA, B.y1);
	}
	const rimX = c.rearLeftOpen !== undefined ? mix(pb.iL, pb.iApex, c.rearLeftOpen)[0] : B.xL + t;
	const bInner: P2[] =
		c.rearLeftOpen !== undefined
			? [[rimX, 0], [B.xR - t, 0], pb.iR, pb.iApex, [rimX, lineZ(pb.iL, pb.iApex, rimX)]]
			: [[B.xL + t, 0], [B.xR - t, 0], pb.iR, pb.iApex, pb.iL];
	endWall(p, bInner, B.y1 - t, B.y1, B.y1);
	const floorCuts: Rect[] = [
		{ a0: B.y0 - 1, a1: c.rearLeftOpen !== undefined ? B.y1 + 1 : LA, b0: B.xL - 1, b1: 0 },
		{ a0: c.notchY, a1: LA, b0: -1, b1: c.xCut }
	];
	floorSlab3(p, B.xL + t, B.xR - t, B.y0, B.y1 - t, c.floor, floorCuts, splits);

	const drawables: Drawable[] = [];
	const lo = [Infinity, Infinity, 0];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const [token, mesh] of bins.meshes) {
		if (mesh.empty) continue;
		const isExt = token === c.colors.ext;
		const stroke = isExt ? c.strokes?.ext : c.strokes?.int;
		drawables.push({
			...mesh.drawable(`${id}-${token.slice(2)}`, token, c.grain),
			...(stroke ? { stroke } : {})
		});
		const b = mesh.bounds();
		for (let k = 0; k < 3; k++) {
			lo[k] = Math.min(lo[k], k === 2 ? 0 : b.min[k]);
			hi[k] = Math.max(hi[k], b.max[k]);
		}
	}
	const focus: Bounds3 = { min: [lo[0], lo[1], lo[2]], max: [hi[0], hi[1], hi[2]] };
	return { drawables, focus };
}

export function crossover3Variant(
	id: string,
	title: string,
	c: Crossover3,
	camera = th15Camera
): LabVariant {
	return { id, title, camera, build: () => buildCrossover3(id, c) };
}
