import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, arc, look, type LabScene, type Look } from './kit';

/** Th-20: a constructivist tower of interlocked orthogonal blocks on one grid. A matte-black
 * pier anchors it; a thick grey frame grips its front around a magenta-striped cube; a grey
 * cube with red and black stripes cantilevers to the right over cobalt, red and yellow cubes;
 * red drums and a yellow block stack on the left; a red barrel vault and a cobalt cube crown it. */
export type Th20 = Readonly<{
	/** Grid unit in m: every block snaps to it. */
	g: number;
	/** Pier height in grid units. */
	pierH: number;
	/** Frame: height of its bottom and outer size in grid units, bar thickness. */
	frameZ: number;
	frameS: number;
	bar: number;
	/** Stripe count on the striped cube faces and on the red/black cube. */
	diag: number;
	bars: number;
	/** Cantilever of the right striped cube (units past the base). */
	reach: number;
	/** Drop the left stack (red drums, yellow block) for a lean variant. */
	left: boolean;
	/** Vault radius in grid units. */
	vault: number;
	/** Shift of the whole right wing up (units). */
	lift: number;
	/** Frame front-left corner (x, y) in units and how deep it reaches back to the pier. */
	frameX: number;
	frameY: number;
	/** Pink shelf radius in units. */
	pinkR: number;
	/** Move the small blue cube from in front of the pier to the left stack. */
	blueLeft: boolean;
	/** Narrow the striped cube by this much (units) so its striped right face shows in the frame. */
	inset: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th20 = {
	g: 1,
	pierH: 16,
	frameZ: 6.5,
	frameS: 5,
	bar: 1.1,
	diag: 9,
	bars: 7,
	reach: 1,
	left: true,
	vault: 2.3,
	lift: 0,
	frameX: -1.6,
	frameY: -2.8,
	pinkR: 1.7,
	blueLeft: false,
	inset: 0,
	bearing: 0.78,
	elevation: 0.6,
	zoom: 1
};

const flat = (c: string): Look => look(c, { edge: false });
const C = {
	grey: flat('citi-grey'),
	black: flat('citi-black'),
	red: flat('citi-red'),
	blue: flat('citi-blue'),
	yellow: flat('citi-yellow'),
	magenta: flat('citi-magenta'),
	white: flat('milk'),
	pink: flat('citi-pink'),
	dot: flat('citi-dot')
};

/** Clips a convex polygon to the rectangle [0,w]×[0,h]. */
function clip(poly: Vec2[], w: number, h: number): Vec2[] {
	const edges: [(p: Vec2) => number][] = [
		[(p) => p[0]],
		[(p) => w - p[0]],
		[(p) => p[1]],
		[(p) => h - p[1]]
	];
	let out = poly;
	for (const [f] of edges) {
		const next: Vec2[] = [];
		for (let i = 0; i < out.length; i++) {
			const a = out[i];
			const b = out[(i + 1) % out.length];
			const fa = f(a);
			const fb = f(b);
			if (fa >= 0) next.push(a);
			if (fa * fb < 0) {
				const t = fa / (fa - fb);
				next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
			}
		}
		out = next;
		if (out.length < 3) return [];
	}
	return out;
}

/** Diagonal stripes on a face of size w×h, origin o with axes u (along w), v (along h), skin
 * thickness along n: alternating colours a and b. */
function diagonal(
	bd: Builder,
	o: Vec3,
	u: Vec3,
	v: Vec3,
	n: Vec3,
	w: number,
	h: number,
	count: number,
	a: Look,
	b: Look
) {
	const step = (w + h) / count;
	for (let i = 0; i < count; i++) {
		const s0 = i * step;
		const s1 = s0 + step;
		// Band between lines x + y = s0 and x + y = s1.
		const poly = clip(
			[
				[s0, 0],
				[s1, 0],
				[s1 - h * 2, h * 2],
				[s0 - h * 2, h * 2]
			].map<Vec2>(([x, y]) => [x, y]),
			w,
			h
		);
		if (poly.length >= 3) bd.extrude(poly, o, u, v, n, 0.06, i % 2 ? a : b);
	}
}

function box(
	b: Builder,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	l: Look,
	g: number
) {
	b.box(x0 * g, x1 * g, y0 * g, y1 * g, z0 * g, z1 * g, l);
}

function build(b: Builder, q: Th20) {
	const { g, lift: L } = q;
	const B = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, l: Look) =>
		box(b, x0, x1, y0, y1, z0, z1, l, g);
	// Black pier.
	B(0, 2.2, 0, 2.2, 0, q.pierH, C.black);
	// 2×4 pale dots on the pier's front face near the base and a pink quarter-disc shelf on its right.
	for (let i = 0; i < 2; i++)
		for (let j = 0; j < 4; j++)
			b.disc(
				[(0.6 + i * 0.6) * g, -0.01, (1.6 + j * 0.5) * g],
				[0, 1, 0],
				0.13 * g,
				0.04,
				C.dot,
				10
			);
	const quarter: Vec2[] = [
		[2.2 * g, 0],
		...arc(q.pinkR * g, 10, -Math.PI / 2, 0).map(([x, y]): Vec2 => [2.2 * g + x, y])
	];
	b.prism(quarter, 0.9 * g, 1.25 * g, C.pink);

	// Grey frame around the striped cube, gripping the pier's front, with an arm rising from it.
	const fz = q.frameZ;
	const S = q.frameS;
	const t = q.bar;
	const fx0 = q.frameX;
	const fy0 = q.frameY;
	B(fx0, fx0 + S, fy0, 2.2, fz, fz + t, C.grey);
	B(fx0, fx0 + S, fy0, 2.2, fz + S - t, fz + S, C.grey);
	B(fx0, fx0 + t, fy0, 2.2, fz, fz + S, C.grey);
	B(fx0 + S - t, fx0 + S, fy0, 2.2, fz, fz + S, C.grey);
	B(fx0 + S - 2.2, fx0 + S, fy0 + 0.4, fy0 + 2.2, fz + S, fz + S + 2.4, C.grey);
	// Striped cube inside the frame, set back from the frame face.
	const ix0 = fx0 + t;
	const ix1 = fx0 + S - t - q.inset;
	const iz0 = fz + t;
	const iz1 = fz + S - t;
	const iy0 = fy0 + 0.9;
	B(ix0, ix1, iy0, 2.2, iz0, iz1, C.white);
	diagonal(
		b,
		[ix0 * g, iy0 * g - 0.04, iz0 * g],
		[1, 0, 0],
		[0, 0, 1],
		[0, 1, 0],
		(ix1 - ix0) * g,
		(iz1 - iz0) * g,
		q.diag,
		C.magenta,
		C.white
	);
	if (q.inset > 0)
		diagonal(
			b,
			[ix1 * g + 0.04, 2.2 * g, iz0 * g],
			[0, -1, 0],
			[0, 0, 1],
			[-1, 0, 0],
			(2.2 - iy0) * g,
			(iz1 - iz0) * g,
			Math.round(q.diag * 0.7),
			C.magenta,
			C.white
		);

	// Right wing: striped cube cantilevered over coloured cubes on a grey L-base.
	B(2.2, 8, -1.2, 4.2, 0, 2.6, C.grey);
	B(6.6, 8, -1.2, 4.2, 2.6, 3.6, C.grey);
	B(2.6, 6, -0.6, 2.6, 2.6 + L * 0, 6.4, C.blue);
	B(5.4, 7.2, -1.0, 0.6, 2.6, 6.4, C.red);
	B(6.2, 8.2, 1.2, 3.8, 3.6, 6.4, C.yellow);
	const rx1 = 7.4 + q.reach;
	B(3.4, rx1, -0.8, 4.0, 6.4 + L, 11.4 + L, C.grey);
	// Red and black vertical bars on the cube's right face.
	const face: Vec3 = [rx1 * g + 0.04, 0, 0];
	const span = 4.0 - -0.8 - 0.6;
	for (let i = 0; i < q.bars * 2 - 1; i++) {
		const y0 = -0.5 + (span * i) / (q.bars * 2 - 1);
		const y1 = -0.5 + (span * (i + 1)) / (q.bars * 2 - 1);
		b.box(
			face[0] - 0.08,
			face[0],
			y0 * g,
			y1 * g,
			(6.8 + L) * g,
			(11.0 + L) * g,
			i % 2 ? C.black : C.red
		);
	}

	// Upper right wing slab with a yellow block under it and a cobalt cube on it.
	B(2.2, 9.2, 2.4, 5.2, 12.6 + L, 13.4 + L, C.grey);
	B(5.2, 7.2, 2.6, 4.6, 11.4 + L, 12.6 + L, C.yellow);
	B(6.6, 8.8, 2.8, 5.0, 13.4 + L, 15.6 + L, C.blue);

	// Left stack: red drums, yellow block, grey cantilever slab.
	if (q.left) {
		b.rod([-3.2 * g, 0.6 * g, 0], [-3.2 * g, 0.6 * g, 5.2 * g], 2.0 * g, C.red, 32);
		B(-5.0, -1.6, -1.6, 1.2, 5.2, 7.6, C.yellow);
		B(-6.4, 0, -1.4, 2.0, 7.6, 8.4, C.grey);
		B(-4.4, -1.6, -0.6, 1.6, 8.4, 11.2, C.red);
		b.rod([-2.4 * g, 2.6 * g, 9.4 * g], [-2.4 * g, 2.6 * g, 13.6 * g], 1.8 * g, C.red, 32);
		B(-3.6, 0, -0.2, 2.0, 0, 1.6, C.grey);
		if (q.blueLeft) B(-4.6, -2.4, -2.4, -0.4, 0, 2.4, C.blue);
		else B(-1.6, 0, -2.2, 0.4, 0, 3.0, C.blue);
	}

	// Crown: grey slab on the pier with a red barrel vault (axis along y).
	const top = q.pierH;
	B(-2.8, 3.6, -1.0, 3.0, top, top + 0.8, C.grey);
	const r = q.vault * g;
	const half: Vec2[] = arc(r, 16, 0, Math.PI);
	b.extrude(
		half,
		[0.4 * g, -0.6 * g, (top + 0.8) * g],
		[1, 0, 0],
		[0, 0, 1],
		[0, 1, 0],
		1.6 * g,
		C.red
	);
}

export function th20(p: Partial<Th20> = {}, id = 'th-20'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	build(b, q);
	return {
		id,
		title: 'Citigrid: interlocked primary blocks around a black pier',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th20Variants: Record<string, Partial<Th20>> = {
	v1a: {},
	v1b: { frameS: 5.6, bar: 1.3, reach: 1.6, elevation: 0.55 },
	v1c: { pierH: 17, vault: 2.6, lift: 0.6, bearing: 0.7 },
	v1d: { diag: 12, bars: 9, frameZ: 6, bearing: 0.85 },
	v1e: { bar: 0.9, frameS: 4.6, reach: 0.4, elevation: 0.66 },
	// Wild: lean tower without the left stack, taller pier.
	v1f: { left: false, pierH: 19, lift: 1.4, vault: 1.8 },
	// Round 2: parents v1b (big frame) and v1c (taller pier); the frame comes forward and the
	// pier's dotted foot is freed.
	v2a: {
		frameS: 6,
		bar: 1.3,
		reach: 1.6,
		frameY: -4,
		frameX: -2,
		blueLeft: true,
		pinkR: 2.2,
		elevation: 0.55,
		zoom: 1.3
	},
	v2b: {
		pierH: 18,
		frameZ: 7,
		frameS: 6,
		bar: 1.2,
		frameY: -4.2,
		frameX: -2.2,
		vault: 2.6,
		lift: 0.8,
		blueLeft: true,
		pinkR: 2.2,
		zoom: 1.3
	},
	v2c: {
		pierH: 18,
		frameZ: 7.4,
		frameS: 6.4,
		bar: 1.4,
		frameY: -3.6,
		frameX: -2.4,
		reach: 1.4,
		diag: 11,
		lift: 1,
		blueLeft: true,
		pinkR: 2.4,
		bearing: 0.72,
		zoom: 1.3
	},
	// Wild: a huge frame that swallows the pier's middle.
	v2d: {
		pierH: 19,
		frameZ: 6,
		frameS: 8,
		bar: 1.6,
		frameY: -4.6,
		frameX: -3.2,
		diag: 13,
		lift: 1.6,
		blueLeft: true,
		pinkR: 2.4,
		zoom: 1.25
	},
	// Round 3: parents v2c and v2b; the striped cube narrows so its second striped face shows.
	v3a: {
		pierH: 18,
		frameZ: 7.4,
		frameS: 6.4,
		bar: 1.2,
		frameY: -3.6,
		frameX: -2.4,
		reach: 1.4,
		diag: 11,
		lift: 1,
		blueLeft: true,
		pinkR: 2.4,
		inset: 1.2,
		bars: 5,
		bearing: 0.72,
		zoom: 1.2
	},
	v3b: {
		pierH: 18,
		frameZ: 7,
		frameS: 6,
		bar: 1.1,
		frameY: -4.2,
		frameX: -2.2,
		vault: 2.6,
		lift: 0.8,
		blueLeft: true,
		pinkR: 2.2,
		inset: 1.1,
		bars: 6,
		zoom: 1.2
	},
	v3c: {
		pierH: 19,
		frameZ: 6.8,
		frameS: 6.6,
		bar: 1.2,
		frameY: -3.8,
		frameX: -2.4,
		reach: 1.8,
		diag: 12,
		lift: 1.4,
		blueLeft: true,
		pinkR: 2.6,
		inset: 1.4,
		bars: 5,
		vault: 2.6,
		bearing: 0.74,
		elevation: 0.56,
		zoom: 1.15
	},
	// Wild: extreme height, giant vault and frame.
	v3d: {
		pierH: 21,
		frameZ: 7,
		frameS: 7.6,
		bar: 1.4,
		frameY: -4.4,
		frameX: -3,
		reach: 2,
		diag: 14,
		lift: 2.6,
		blueLeft: true,
		pinkR: 2.8,
		inset: 1.8,
		bars: 4,
		vault: 3.2,
		zoom: 1.1
	},
	// Round 4: parents v3a and v3c; framed closer, the striped cube narrowed further.
	v4a: {
		pierH: 18,
		frameZ: 7.4,
		frameS: 6.4,
		bar: 1.2,
		frameY: -3.6,
		frameX: -2.4,
		reach: 1.4,
		diag: 10,
		lift: 1,
		blueLeft: true,
		pinkR: 2.4,
		inset: 1.6,
		bars: 5,
		bearing: 0.72,
		zoom: 1.3
	},
	v4b: {
		pierH: 19,
		frameZ: 6.8,
		frameS: 6.6,
		bar: 1.2,
		frameY: -3.8,
		frameX: -2.4,
		reach: 1.8,
		diag: 11,
		lift: 1.4,
		blueLeft: true,
		pinkR: 2.6,
		inset: 1.6,
		bars: 5,
		vault: 2.6,
		bearing: 0.74,
		elevation: 0.56,
		zoom: 1.25
	}
};
