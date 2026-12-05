import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import {
	bounds,
	box,
	cut,
	drawable,
	frontGable,
	innerProfile,
	shell,
	type Gable,
	type Hole,
	type Solid
} from './builder-b-geom';

/** Wall, roof and end thickness, the inner skin share and the deep portal ring. */
const T = 0.55;
const SKIN = 0.07;
const PORTAL = 0.3;
const A: Gable = { xl: -5.2, xr: 0, e: 3.4, r: 7.8 };
const B: Gable = { xl: 0, xr: 6.6, e: 3.0, r: 5.4 };
const A_Y = [0, 14] as const;
const B_Y = [2.8, 17.3] as const;

const door: Hole = { y0: 3.8, y1: 5.4, axis: 1, min: -1, max: 2.4 };
const skylight: Hole = { y0: 4.2, y1: 7.6, axis: 0, min: -2.3, max: -0.5 };
const court: Hole = { y0: 6.0, y1: 14.7, axis: 0, min: 1.0, max: 5.0 };
const frontWindow: Hole = { y0: 4.6, y1: 6.8, axis: 1, min: 0.7, max: 2.5 };
const rearWindow: Hole = { y0: 14.5, y1: 15.6, axis: 1, min: 0.5, max: 2.5 };

function layer(d0: number, d1: number): Solid[] {
	return [
		...shell(A, A_Y[0], A_Y[1], d0, d1, { lw: [], lr: [], rr: [skylight], rw: [door] }),
		...shell(B, B_Y[0], B_Y[1], d0, d1, {
			lr: [court],
			rr: [court],
			rw: [frontWindow, rearWindow]
		}),
		...shell(B, A_Y[1], B_Y[1], d0, d1, { lw: [] })
	];
}

function ends(y: number, inward: 1 | -1, g: Gable): { outer: Solid[]; inner: Solid[] } {
	const p = innerProfile(g, T);
	const skinY = y + inward * (T - SKIN);
	const faceY = y + inward * T;
	return {
		outer: cut(p, Math.min(y, skinY), Math.max(y, skinY)),
		inner: cut(p, Math.min(skinY, faceY), Math.max(skinY, faceY))
	};
}

function build(): Readonly<{ drawables: readonly Drawable[]; focus: Bounds3 }> {
	const aBack = ends(A_Y[1], -1, A);
	const bBack = ends(B_Y[1], -1, B);
	const outer: Solid[] = [
		...layer(0, T - SKIN),
		...aBack.outer,
		...bBack.outer,
		box(A.xl + T + PORTAL, A.xr - T - PORTAL, 0, 1.0, 0, 0.32),
		...frontGable(B, B_Y[0], T, T + PORTAL, 0.5)
	];
	const inner: Solid[] = [
		...layer(T - SKIN, T),
		...aBack.inner,
		...bBack.inner,
		...shell(A, 0, 1.0, T, T + PORTAL, { lw: [], lr: [], rr: [], rw: [] }),
		...shell(B, B_Y[0], B_Y[0] + 1.0, T, T + PORTAL, { lr: [], rr: [], rw: [] }),
		box(A.xl + T, A.xr - T, 1.0, A_Y[1] - T, 0, 0.2),
		box(A.xl + T, A.xr - T, 9.0, A_Y[1] - T, 0.2, 0.55),
		box(B.xl, B.xr - T, B_Y[0], A_Y[1], 0, 0.2),
		box(B.xl + T, B.xr - T, A_Y[1], B_Y[1] - T, 0, 0.2)
	];
	return {
		drawables: [
			drawable('04-th-15-v4-shell', outer, '--neutral-150'),
			drawable('04-th-15-v4-cavity', inner, '--model-grey')
		],
		focus: bounds(outer)
	};
}

/** Two-tone hollow concrete cast: pale outer shell, grey inner skin, deep portal frames. */
export const variant = {
	id: '04-th-15-v4',
	title: 'Two-tone hollow cast with deep portal frames',
	camera: {
		bearingRad: 0.76,
		elevationRad: 0.5,
		fill: 0.9,
		zoom: 1.05,
		marginM: 1.2
	},
	build
} as const;
