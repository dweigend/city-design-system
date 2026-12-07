import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, add, look, plate, scale, type Hole, type LabScene } from './kit';

/** Th-15: an off-white concrete monolith of two hollow gable shells that run into each other.
 * The tall shell is open at its front gable; the low shell is offset to the side and back and
 * crashes into its flank. Two clean rectangular cuts slice through the roof slopes so light
 * falls through onto the gable walls. */
export type Th15 = Readonly<{
	/** Tall shell: width, length, eave and ridge height in m. */
	aW: number;
	aL: number;
	aE: number;
	aR: number;
	/** Low shell: width, length, eave and ridge height, and plan offset (x, y) from the tall shell. */
	bW: number;
	bL: number;
	bE: number;
	bR: number;
	bX: number;
	bY: number;
	/** Low shell turned 90° (ridge across the tall one) instead of parallel. */
	cross: boolean;
	/** Wall/roof thickness in m. */
	t: number;
	/** Roof cut in the tall shell's right slope: start along the ridge, length, and slope share (0..1). */
	cutA: readonly [number, number, number, number];
	/** Roof cut in the low shell's right slope: same form. */
	cutB: readonly [number, number, number, number];
	/** Open the low shell's front gable too. */
	openB: boolean;
	ink: number;
	/** Concrete grain amount (0 = smooth) and a shaded lining inside the open gables. */
	grain: number;
	lining: boolean;
	/** Round 3 fix: `openB` really opens the low shell's front (rounds 1–2 had it inverted). */
	fixOpen: boolean;
	/** Lining colour token. */
	liner: string;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th15 = {
	aW: 6.5,
	aL: 12,
	aE: 4.2,
	aR: 7.6,
	bW: 5.6,
	bL: 13,
	bE: 3.4,
	bR: 6.0,
	bX: 5,
	bY: 4.5,
	cross: false,
	t: 0.4,
	cutA: [3.4, 2.8, 0.3, 0.75],
	cutB: [8.6, 3.0, 0.35, 0.95],
	openB: true,
	ink: 0.12,
	grain: 0.05,
	lining: false,
	fixOpen: false,
	liner: 'concrete-shade',
	bearing: 0.78,
	elevation: 0.56,
	zoom: 1
};

const Z: Vec3 = [0, 0, 1];

type Shell = Readonly<{
	/** Front-left floor corner, axis along the ridge (el) and across (ew, to the right). */
	o: Vec3;
	el: Vec3;
	ew: Vec3;
	W: number;
	L: number;
	E: number;
	R: number;
	openFront: boolean;
	lining?: boolean;
	rightHoles: Hole[];
	wallHoles: Hole[];
	leftWallHoles: Hole[];
}>;

/** Hollow gable shell: floor, two long walls, closed back gable, two roof slopes (with cuts). */
function shell(b: Builder, s: Shell, t: number, c: ReturnType<typeof palette>) {
	const P = (w: number, l: number, z: number): Vec3 =>
		add(add(add(s.o, scale(s.ew, w)), scale(s.el, l)), [0, 0, z]);
	const inward = scale(s.ew, -1);
	// Floor slab.
	plate(b, P(0, 0, 0.3), s.ew, s.el, [0, s.W], [0, s.L], 0.3, [], c.concrete);
	// Long walls: right (outer face at W) and left (outer face at 0).
	plate(b, P(s.W, 0, 0), s.el, Z, [0, s.L], [0, s.E], t, s.wallHoles, c.concrete);
	plate(b, P(0, s.L, 0), scale(s.el, -1), Z, [0, s.L], [0, s.E], t, s.leftWallHoles, c.concrete);
	// Gable ends: back always, front unless open.
	const gable: Vec2[] = [
		[0, 0],
		[s.W, 0],
		[s.W, s.E],
		[s.W / 2, s.R],
		[0, s.E]
	];
	b.extrude(gable, P(0, s.L - t, 0), s.ew, Z, s.el, t, c.concrete);
	if (s.lining) {
		const inner: Vec2[] = [
			[t, 0.3],
			[s.W - t, 0.3],
			[s.W - t, s.E - 0.2],
			[s.W / 2, s.R - t * 1.6],
			[t, s.E - 0.2]
		];
		b.extrude(inner, P(0, s.L - t - 0.04, 0), s.ew, Z, s.el, 0.04, c.shade);
		b.box(...span(P(t, t, 0.3), P(s.W - t, s.L - t, 0.32)), c.shade);
	}
	if (!s.openFront) b.extrude(gable, P(0, 0, 0), s.ew, Z, s.el, t, c.concrete);
	// Roof slopes from each eave to the ridge, thickness inward.
	const half = s.W / 2;
	const len = Math.hypot(half, s.R - s.E);
	const up = (dir: Vec3): Vec3 => add(scale(dir, half / len), [0, 0, (s.R - s.E) / len]);
	plate(b, P(s.W, 0, s.E), s.el, up(inward), [0, s.L], [0, len], t, s.rightHoles, c.concrete);
	plate(b, P(0, s.L, s.E), scale(s.el, -1), up(s.ew), [0, s.L], [0, len], t, [], c.concrete);
	return len;
}

/** Box corners from two opposite points, for b.box(x0, x1, y0, y1, z0, z1). */
function span(p: Vec3, q: Vec3): [number, number, number, number, number, number] {
	return [p[0], q[0], p[1], q[1], p[2], q[2]];
}

function palette(q: Th15) {
	return {
		concrete: look('concrete-white', {
			ink: q.ink,
			...(q.grain > 0 && { grain: { amount: q.grain, cellM: 0.3 } })
		}),
		shade: look(q.liner, { ink: q.ink }),
		figure: look('concrete-shade', { edge: false })
	};
}

function cut(spec: Th15['cutA'], len: number): Hole {
	const [a0, al, s0, s1] = spec;
	return { a0, a1: a0 + al, b0: len * s0, b1: len * s1 };
}

function slopeLen(W: number, E: number, R: number) {
	return Math.hypot(W / 2, R - E);
}

export function th15(p: Partial<Th15> = {}, id = 'th-15'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const c = palette(q);
	const X: Vec3 = [1, 0, 0];
	const Y: Vec3 = [0, 1, 0];
	// Tall shell: ridge along y, open gable facing the viewer, a door into the low shell's porch.
	shell(
		b,
		{
			o: [0, 0, 0],
			el: Y,
			ew: X,
			W: q.aW,
			L: q.aL,
			E: q.aE,
			R: q.aR,
			openFront: true,
			lining: q.lining,
			rightHoles: [cut(q.cutA, slopeLen(q.aW, q.aE, q.aR))],
			wallHoles: [{ a0: q.bY + 1.2, a1: q.bY + 2.4, b0: 0.3, b1: 2.6 }],
			leftWallHoles: []
		},
		q.t,
		c
	);
	// Low shell: parallel and offset, or turned across the tall one.
	const bLen = slopeLen(q.bW, q.bE, q.bR);
	const low: Shell = q.cross
		? {
				o: [q.bX + q.bL, q.bY, 0],
				el: [-1, 0, 0],
				ew: Y,
				W: q.bW,
				L: q.bL,
				E: q.bE,
				R: q.bR,
				openFront: q.openB === q.fixOpen,
				rightHoles: [],
				wallHoles: [],
				leftWallHoles: []
			}
		: {
				o: [q.bX, q.bY, 0],
				el: Y,
				ew: X,
				W: q.bW,
				L: q.bL,
				E: q.bE,
				R: q.bR,
				openFront: q.openB === q.fixOpen,
				lining: q.lining,
				rightHoles: [cut(q.cutB, bLen)],
				wallHoles: [
					{ a0: 1.4, a1: 3.4, b0: 0.9, b1: 2.7 },
					{ a0: q.bL - 1.6, a1: q.bL - 1.0, b0: 1.0, b1: 2.6 }
				],
				leftWallHoles: []
			};
	if (q.cross)
		low.leftWallHoles.push(cut([q.bL - 4.5, 2.6, 0.12, 0.62], q.bE), {
			a0: 1.4,
			a1: 3.4,
			b0: 0.9,
			b1: 2.7
		});
	shell(b, q.cross ? { ...low, rightHoles: [cut(q.cutB, bLen)] } : low, q.t, c);
	// Scale figure in front.
	const fx = q.aW * 0.75;
	b.pill([fx, -4.5, 0.25], [fx, -4.5, 1.45], 0.2, c.figure, 10);
	b.sphere([fx, -4.5, 1.75], 0.13, c.figure, 10);
	return {
		id,
		title: 'Two colliding concrete gable shells with roof cuts',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.88, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th15Variants: Record<string, Partial<Th15>> = {
	v1a: {},
	v1b: { bX: 4.6, bY: 3.5, bR: 6.4, bearing: 0.7 },
	v1c: { aR: 8.4, aL: 11, bL: 14, cutB: [7.5, 3.6, 0.3, 0.95], elevation: 0.5 },
	v1d: { t: 0.55, cutA: [2.6, 3.4, 0.25, 0.8], bearing: 0.88 },
	v1e: { bE: 3.0, bR: 5.4, bW: 5.0, bX: 5.4, openB: false },
	// Wild: the low shell turned across the tall one.
	v1f: { cross: true, bX: 3.5, bY: 4, bL: 10, cutB: [2, 2.6, 0.3, 0.9] },
	// Round 2: parents v1a and v1d (thick shell); smooth concrete, the low shell pushed
	// further into the tall one so the roofs collide, shaded interiors.
	v2a: { grain: 0, bX: 4, bY: 3.2, lining: true, zoom: 1.3 },
	v2b: {
		grain: 0,
		t: 0.55,
		bX: 3.8,
		bY: 3,
		bR: 6.4,
		cutA: [2.6, 3.4, 0.25, 0.8],
		lining: true,
		bearing: 0.84,
		zoom: 1.3
	},
	v2c: {
		grain: 0,
		bX: 4.4,
		bY: 2.4,
		bL: 14,
		aR: 8,
		cutB: [9.2, 3.2, 0.3, 0.95],
		lining: true,
		elevation: 0.5,
		zoom: 1.3
	},
	// Wild: crossed shells with a deep overlap.
	v2d: {
		grain: 0,
		cross: true,
		bX: 2.5,
		bY: 3,
		bL: 11,
		bR: 6.4,
		cutB: [1.6, 3, 0.25, 0.9],
		lining: true,
		zoom: 1.3
	},
	// Round 3: parents v2a and v2b; open porch on the low shell, darker interior, the tall cut
	// moved to where the low roof runs in.
	v3a: {
		grain: 0,
		bX: 4,
		bY: 3.2,
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		cutA: [2.2, 2.6, 0.2, 0.62],
		zoom: 1.2
	},
	v3b: {
		grain: 0,
		t: 0.55,
		bX: 3.8,
		bY: 3,
		bR: 6.4,
		cutA: [2.0, 3.0, 0.22, 0.7],
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		bearing: 0.84,
		zoom: 1.2
	},
	v3c: {
		grain: 0,
		t: 0.5,
		bX: 4.2,
		bY: 1.6,
		bL: 13.5,
		bE: 3.6,
		cutA: [2.4, 2.8, 0.22, 0.7],
		cutB: [8.8, 3.2, 0.32, 0.96],
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		zoom: 1.2
	},
	// Wild: the low shell slides far forward, both gables open side by side.
	v3d: {
		grain: 0,
		bX: 5.2,
		bY: 0,
		bL: 15,
		cutA: [4, 3, 0.25, 0.75],
		cutB: [10, 3, 0.3, 0.95],
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		zoom: 1.15
	},
	// Round 4: parent v3c; the tall cut slides up the slope, framed closer.
	v4a: {
		grain: 0,
		t: 0.5,
		bX: 4.2,
		bY: 1.6,
		bL: 13.5,
		bE: 3.6,
		cutA: [2.0, 3.0, 0.3, 0.8],
		cutB: [8.8, 3.2, 0.32, 0.96],
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		zoom: 1.35
	},
	v4b: {
		grain: 0,
		t: 0.45,
		aR: 8.2,
		bX: 4.2,
		bY: 1.6,
		bL: 13.5,
		bE: 3.6,
		cutA: [2.2, 2.8, 0.28, 0.76],
		cutB: [8.8, 3.2, 0.32, 0.96],
		lining: true,
		fixOpen: true,
		liner: 'concrete-dark',
		bearing: 0.74,
		zoom: 1.35
	}
};
