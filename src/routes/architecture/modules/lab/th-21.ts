import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, plate, type Hole, type LabScene } from './kit';

/** Th-21: a cardboard-model house of one folded ribbon. Cream floor decks and slanted sky-blue
 * ramps zigzag up three levels; thin slate wall planes slot through the decks, run past them
 * and are punched with arched doors and square windows. */
export type Th21 = Readonly<{
	/** Square plan side in m and storey height in m. */
	span: number;
	h: number;
	/** Deck and wall thickness in m. */
	deck: number;
	wall: number;
	/** Ramp width in m and how far the entrance ramp reaches out in front (m). */
	rampW: number;
	reach: number;
	/** How far walls run past the deck they stop at (m). */
	ext: number;
	/** How far blue slabs overhang the walls (m). */
	over: number;
	/** Ink outline opacity and width. */
	ink: number;
	inkW: number;
	/** Small inner stair under the middle ramp. */
	stair: boolean;
	/** Middle ramp colour: cream (like the decks) or blue (like the other ramps). */
	midCream: boolean;
	/** Arch door width in m. */
	archW: number;
	/** Window scale on the right and back walls. */
	winS: number;
	/** Number of storeys the ribbon climbs (3 as in the model, 4 for a taller variant). */
	storeys: 3 | 4;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th21 = {
	span: 8,
	h: 3,
	deck: 0.22,
	wall: 0.25,
	rampW: 1.6,
	reach: 6,
	ext: 0.7,
	over: 1.6,
	ink: 0.8,
	inkW: 1.4,
	stair: true,
	midCream: true,
	archW: 1.05,
	winS: 1,
	storeys: 3,
	bearing: 0.72,
	elevation: 0.58,
	zoom: 1
};

function palette(q: Th21) {
	const ink = { ink: q.ink, inkWidth: q.inkW, inkColor: '--lab-card-ink' } as const;
	return {
		cream: look('card-cream', ink),
		ramp: look('card-ramp', ink),
		slate: look('card-slate', ink),
		steel: look('card-steel', ink)
	};
}

type P = ReturnType<typeof palette>;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];

/** Wall along x at y (front face at y, thickness into +y). */
function wallX(
	b: Builder,
	y: number,
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	t: number,
	holes: Hole[],
	l = palette(base).slate
) {
	plate(b, [0, y, 0], X, Z, [x0, x1], [z0, z1], t, holes, l);
}

/** Wall along y at x (visible face at x looking +x, thickness into -x). */
function wallY(
	b: Builder,
	x: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	t: number,
	holes: Hole[],
	l = palette(base).slate
) {
	plate(b, [x, 0, 0], Y, Z, [y0, y1], [z0, z1], t, holes, l);
}

/** Ramp slab rising by `rise` over `run` along a plan direction, `w` wide to the left of travel. */
function ramp(
	b: Builder,
	start: Vec3,
	dir: Vec2,
	run: number,
	rise: number,
	w: number,
	t: number,
	l: P['ramp']
) {
	const u: Vec3 = [dir[0], dir[1], 0];
	b.extrude(
		[
			[0, -t],
			[run, rise - t],
			[run, rise],
			[0, 0]
		],
		start,
		u,
		Z,
		[-dir[1], dir[0], 0],
		w,
		l
	);
}

function deck(
	b: Builder,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z: number,
	q: Th21,
	l: P['cream']
) {
	b.box(x0, x1, y0, y1, z - q.deck, z, l);
}

function build(b: Builder, q: Th21) {
	const c = palette(q);
	const { span: S, h, wall: t, ext, rampW: rw, over } = q;
	const k = S / 8;
	const top = q.storeys * h;
	// Ground pad inside the front-left room.
	deck(b, 0, 3.8 * k, 0, 5.5 * k, 0.12, q, c.cream);
	// Level 1: left room deck and the right deck the entrance ramp lands on (it runs past the right wall).
	deck(b, -0.2, 4.4 * k, 0.4, 5.6 * k, h, q, c.cream);
	deck(b, 3.8 * k, S + over, 1.2 * k, 6 * k, h, q, c.cream);
	// Level 2: big left deck with a blue overhang past the left wall, right back deck.
	deck(b, 0, 3.6 * k, 0.4, S, 2 * h, q, c.cream);
	b.box(-over, 0, 2.2 * k, S, 2 * h - q.deck, 2 * h, c.ramp);
	deck(b, 3.6 * k, S, 4.6 * k, S, 2 * h, q, c.cream);
	// Level 3: floating top deck and blue roof slabs overhanging the back walls.
	deck(b, 1.4 * k, 6.6 * k, 4.6 * k, 7.6 * k, 3 * h, q, c.cream);
	b.box(-over * 0.5, 3.35 * k, 6 * k, S + over * 0.5, top - q.deck, top, c.ramp);
	b.box(6.6 * k, S + over, 5.2 * k, S, top - q.deck, top, c.ramp);
	if (q.storeys === 4) {
		deck(b, 3.6 * k, S, 0.6 * k, 4.4 * k, 4 * h, q, c.cream);
		ramp(b, [6.6 * k, 4.6 * k + rw, 3 * h], [0, -1], 2.4 * k, h, rw, q.deck, c.ramp);
	}

	// Ramps: entrance (+y), middle (-x) and upper (+y): the folded ribbon.
	const r0x = 5.6 * k;
	ramp(b, [r0x + rw, 1.2 * k - q.reach, 0], [0, 1], q.reach, h, rw, q.deck, c.ramp);
	ramp(
		b,
		[7.4 * k, 1.4 * k + rw, h],
		[-1, 0],
		7.4 * k - 3.6 * k,
		h,
		rw,
		q.deck,
		q.midCream ? c.cream : c.ramp
	);
	ramp(b, [3.3 * k, 1.0 * k, 2 * h], [0, 1], 3.6 * k, h, rw, q.deck, c.ramp);
	if (q.stair) b.steps([7 * k, 3.4 * k, 0], [-1, 0], 2.6 * k, h, 1.1, 10, c.cream, 0.18);

	// Wall planes, slotted through the decks and running past them.
	const door = (a: number, top: number, w = q.archW): Hole => ({
		a0: a,
		a1: a + w,
		b0: top - 2.4,
		b1: top,
		arch: true
	});
	const win = (a: number, z: number, w = 1.2, hh = 1.2): Hole => ({
		a0: a,
		a1: a + w,
		b0: z,
		b1: z + hh
	});
	wallX(
		b,
		0,
		0.6 * k,
		3.6 * k,
		0,
		2 * h + ext,
		t,
		[door(1.0 * k, 2.4), win(1.0 * k + 1.3, h + 0.8, 1.0, 1.3)],
		c.slate
	);
	wallY(
		b,
		0,
		0,
		5.8 * k,
		-0.0,
		2 * h,
		t,
		[win(1.0 * k, 1.1, 1.0, 1.3), win(3.6 * k, h + 0.9, 1.2, 1.2)],
		c.steel
	);
	wallY(
		b,
		3.6 * k,
		3 * k,
		S + ext,
		h,
		top + ext,
		t,
		[door(0.6 * k + 3 * k, 2 * h + 2.4), win(6.4 * k, 2 * h + 0.9, 0.9, 1.2)],
		c.slate
	);
	wallX(
		b,
		S,
		3.6 * k,
		S,
		h,
		top + ext * 0.6,
		t,
		[win(5.4 * k, 2 * h + 0.9, 1.4 * q.winS, 1.1 * q.winS)],
		c.steel
	);
	wallY(
		b,
		S,
		1.4 * k,
		S - 0.6,
		-ext * 0.4,
		2 * h + ext,
		t,
		[win(3.4 * k - (q.winS - 1), h + 0.9, 1.8 * q.winS, 0.9 * q.winS)],
		c.steel
	);
}

export function th21(p: Partial<Th21> = {}, id = 'th-21'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	build(b, q);
	return {
		id,
		title: 'Folded cardboard ribbon of decks, ramps and slotted walls',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th21Variants: Record<string, Partial<Th21>> = {
	v1a: {},
	v1b: { h: 3.4, rampW: 1.4, reach: 5, bearing: 0.6 },
	v1c: { span: 9, ext: 1.1, over: 2.2, elevation: 0.5 },
	v1d: { midCream: false, ink: 1, inkW: 2, bearing: 0.85 },
	v1e: { h: 2.8, reach: 7, stair: false, elevation: 0.66 },
	// Wild: a fourth storey and a second turn of the ribbon.
	v1f: { storeys: 4, ext: 0.4, over: 1, zoom: 0.95 },
	// Round 2: walls are now one welded plate with real openings. Parents v1a and v1c.
	v2a: { zoom: 1.3 },
	v2b: { span: 9, ext: 1.1, over: 2.2, elevation: 0.5, zoom: 1.3 },
	v2c: { rampW: 2, h: 3.3, reach: 6.5, ink: 0.9, inkW: 1.8, zoom: 1.3 },
	// Wild: steep stacked ribbon, small plan, long overhangs.
	v2d: { span: 7, h: 3.6, rampW: 1.5, over: 2.6, ext: 1.2, reach: 5, zoom: 1.25 },
	// Round 3: parents v2a and v2c; wider arches, stronger ink, steeper entrance ramp.
	v3a: { archW: 1.4, ink: 0.9, inkW: 1.8, reach: 5, zoom: 1.15 },
	v3b: { rampW: 2, h: 3.3, reach: 5.5, archW: 1.4, ink: 0.95, inkW: 2, zoom: 1.15 },
	v3c: {
		rampW: 1.9,
		h: 3.2,
		reach: 5,
		archW: 1.5,
		ink: 0.95,
		inkW: 2,
		over: 2,
		ext: 1,
		bearing: 0.66,
		elevation: 0.54,
		zoom: 1.15
	},
	// Wild: four storeys, the ribbon makes a second turn.
	v3d: { storeys: 4, rampW: 1.8, archW: 1.4, ink: 0.95, inkW: 2, reach: 5, zoom: 1.05 },
	// Round 4: parents v3c and v3b; bigger windows, framed closer.
	v4a: {
		rampW: 1.9,
		h: 3.2,
		reach: 5,
		archW: 1.5,
		ink: 0.95,
		inkW: 2,
		over: 2,
		ext: 1,
		winS: 1.35,
		bearing: 0.66,
		elevation: 0.54,
		zoom: 1.3
	},
	v4b: { rampW: 2, h: 3.3, reach: 5.5, archW: 1.4, ink: 0.95, inkW: 2, winS: 1.3, zoom: 1.3 }
};
