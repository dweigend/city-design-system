import type { Bounds3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import {
	bounds,
	box,
	cut,
	drawable,
	frontGable,
	innerProfile,
	mid,
	ridgeZ,
	shell,
	type Gable,
	type Hole,
	type Solid
} from './builder-b-geom';

/** A's bold tunnel shell, B's frame thickness, the dark inner skin of the tunnel. */
const TA = 0.7;
const TB = 0.55;
const SKIN = 0.08;
const A: Gable = { xl: -5.2, xr: 0, e: 3.4, r: 7.8 };
const B: Gable = { xl: 0, xr: 6.6, e: 3.0, r: 5.4 };
const A_Y = [0, 14] as const;
const B_Y = [3.4, 18.2] as const;
/** B's solid front canopy ends here; the rear portal arch starts at PORTAL_Y. */
const CANOPY_Y = 7.4;
const PORTAL_Y = 17.4;
const BEAM = { half: 0.2, depth: 0.42, drop: 0.12 } as const;
const PARAPET = 1.1;
/** Stepped courtyard deck: [y0, y1, top z]. */
const DECK = [
	[CANOPY_Y, 10.7, 0.4],
	[10.7, A_Y[1], 0.6],
	[A_Y[1], B_Y[1], 0.8]
] as const;

const door: Hole = { y0: 4.2, y1: 5.8, axis: 1, min: -1, max: 2.4 };
const skylight: Hole = { y0: 4.4, y1: 7.8, axis: 0, min: -2.3, max: -0.5 };
const frontWindow: Hole = { y0: 5.0, y1: 7.2, axis: 1, min: 0.7, max: 2.5 };
const rearWindow: Hole = { y0: 15.2, y1: 16.3, axis: 1, min: 0.5, max: 2.5 };
const parapet: Hole = { y0: A_Y[1], y1: PORTAL_Y, axis: 1, min: PARAPET, max: 1e3 };

function tunnel(d0: number, d1: number): Solid[] {
	return shell(A, A_Y[0], A_Y[1], d0, d1, { lw: [], lr: [], rr: [skylight], rw: [door] });
}

function frame(): Solid[] {
	const xm = mid(B);
	const top = ridgeZ(B, 0) - BEAM.drop;
	return [
		...shell(B, B_Y[0], B_Y[1], 0, TB, { rw: [frontWindow, rearWindow] }),
		...shell(B, B_Y[0], CANOPY_Y, 0, TB, { lr: [], rr: [] }),
		...shell(B, PORTAL_Y, B_Y[1], 0, TB, { lr: [], rr: [] }),
		...shell(B, A_Y[1], B_Y[1], 0, TB, { lw: [parapet] }),
		box(xm - BEAM.half, xm + BEAM.half, CANOPY_Y, PORTAL_Y, top - BEAM.depth, top),
		...frontGable(B, B_Y[0], TB, TB, 0.45)
	];
}

function deck(): Solid[] {
	return [
		box(B.xl, B.xr - TB, B_Y[0], CANOPY_Y, 0, 0.2),
		...DECK.map(([y0, y1, z]) => box(y0 < A_Y[1] ? B.xl : B.xl + TB, B.xr - TB, y0, y1, 0, z))
	];
}

function build(): Readonly<{ drawables: readonly Drawable[]; focus: Bounds3 }> {
	const back = innerProfile(A, TA);
	const outer: Solid[] = [
		...tunnel(0, TA - SKIN),
		...cut(back, A_Y[1] - TA + SKIN, A_Y[1]),
		...frame(),
		...deck()
	];
	const inner: Solid[] = [
		...tunnel(TA - SKIN, TA),
		...cut(back, A_Y[1] - TA, A_Y[1] - TA + SKIN),
		box(A.xl + TA, A.xr - TA, A_Y[0], A_Y[1] - TA, 0, 0.2)
	];
	return {
		drawables: [
			drawable('04-th-15-v6-frame', outer, '--neutral-150'),
			drawable('04-th-15-v6-tunnel', inner, '--neutral-400')
		],
		focus: bounds(outer)
	};
}

/** Closed-back hollow tunnel beside an open skeletal courtyard frame. */
export const variant = {
	id: '04-th-15-v6',
	title: 'Open skeletal courtyard frame pavilion',
	camera: {
		bearingRad: 0.76,
		elevationRad: 0.5,
		fill: 0.9,
		zoom: 1.05,
		marginM: 1.2
	},
	build
} as const;
