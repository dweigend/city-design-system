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

/** Shell thickness, inner reveal skin and fine plaster grain. */
const T = 0.55;
const SKIN = 0.08;
const GRAIN = { amount: 0.035, cellM: 0.04 } as const;
const A: Gable = { xl: -4.8, xr: 0, e: 3.9, r: 8.6 };
const B: Gable = { xl: 0, xr: 5.8, e: 3.2, r: 6.0 };
const A_Y = [0, 14] as const;
const B_Y = [2.8, 17.3] as const;

/** The diagonal light-slit: stepped plan cuts that run from A's ridge at the front, across the
 * shared eave, to B's right slope at the back, widening as they go. */
const SLIT = { y0: 1.6, y1: 14.6, step: 1.0, x0: -2.4, run: 0.55, w0: 1.1, grow: 0.1 } as const;

function slit(): Hole[] {
	const holes: Hole[] = [];
	for (let y = SLIT.y0; y < SLIT.y1 - 1e-6; y += SLIT.step) {
		const yc = y + SLIT.step / 2 - SLIT.y0;
		const xc = SLIT.x0 + SLIT.run * yc;
		const w = SLIT.w0 + SLIT.grow * yc;
		holes.push({
			y0: y,
			y1: y + SLIT.step,
			axis: 0,
			min: xc - w / 2,
			max: Math.min(xc + w / 2, B.xr - 0.9)
		});
	}
	return holes;
}

const door: Hole = { y0: 3.8, y1: 5.4, axis: 1, min: -1, max: 2.4 };
const frontWindow: Hole = { y0: 4.6, y1: 6.8, axis: 1, min: 0.7, max: 2.5 };
const rearWindow: Hole = { y0: 14.5, y1: 15.6, axis: 1, min: 0.5, max: 2.5 };

function layer(d0: number, d1: number, cuts: readonly Hole[]): Solid[] {
	return [
		...shell(A, A_Y[0], A_Y[1], d0, d1, { lw: [], lr: cuts, rr: cuts, rw: [door] }),
		...shell(B, B_Y[0], B_Y[1], d0, d1, { lr: cuts, rr: cuts, rw: [frontWindow, rearWindow] }),
		...shell(B, A_Y[1], B_Y[1], d0, d1, { lw: [] })
	];
}

function endWall(g: Gable, y: number): { outer: Solid; inner: Solid } {
	const p = innerProfile(g, T);
	return {
		outer: cut(p, y - T + SKIN, y)[0],
		inner: cut(p, y - T, y - T + SKIN)[0]
	};
}

function build(): Readonly<{ drawables: readonly Drawable[]; focus: Bounds3 }> {
	const cuts = slit();
	const aBack = endWall(A, A_Y[1]);
	const bBack = endWall(B, B_Y[1]);
	const outer: Solid[] = [
		...layer(0, T - SKIN, cuts),
		aBack.outer,
		bBack.outer,
		...frontGable(B, B_Y[0], T, T, 0.45)
	];
	const inner: Solid[] = [
		...layer(T - SKIN, T, cuts),
		aBack.inner,
		bBack.inner,
		box(A.xl + T, A.xr - T, A_Y[0], A_Y[1] - T, 0, 0.22),
		box(B.xl, B.xr - T, B_Y[0], A_Y[1], 0, 0.22),
		box(B.xl + T, B.xr - T, A_Y[1], B_Y[1] - T, 0, 0.22)
	];
	return {
		drawables: [
			drawable('04-th-15-v5-shell', outer, '--neutral-100', GRAIN),
			drawable('04-th-15-v5-reveal', inner, '--neutral-150', GRAIN)
		],
		focus: bounds(outer)
	};
}

/** Steep cathedral pitch, with one stepped diagonal light-slit through both roofs. */
export const variant = {
	id: '04-th-15-v5',
	title: 'Steep cathedral pitch with diagonal light-slit',
	camera: {
		bearingRad: 0.76,
		elevationRad: 0.5,
		fill: 0.9,
		zoom: 1.05,
		marginM: 1.2
	},
	build
} as const;
