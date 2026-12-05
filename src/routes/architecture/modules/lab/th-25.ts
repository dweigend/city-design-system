import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene } from './kit';

/** Th-25: a pale sky-blue frame body, carved open diagonally at the front and open at the top
 * onto a cream interior, stands on a stepped weathered-steel threshold. A cork box with a
 * corner ribbon window cantilevers out of the right side and hangs from one angled steel tie
 * dropped from a cross-beam that spans the open top. */
export type Th25 = Readonly<{
	/** Body plan width (x), depth (y) and height (z) in m, wall thickness in m. */
	w: number;
	d: number;
	h: number;
	wall: number;
	/** Front opening: left jamb x at the bottom and top (the diagonal cut), lintel height. */
	jambLow: number;
	jambHigh: number;
	lintelZ: number;
	/** Front-right low wall: left x and top height at its two ends (sloped top). */
	lowX: number;
	lowZ0: number;
	lowZ1: number;
	/** Share of the roof width that stays closed on the left (0..1). */
	roofShare: number;
	/** Cork box: projection beyond the right wall, depth, bottom, band and ribbon heights in m. */
	project: number;
	boxD: number;
	boxY: number;
	boxZ: number;
	band: number;
	/** Upper cork band thickness in m (the lower band is `band`). */
	bandTop: number;
	ribbon: number;
	/** Mullion spacing in m. */
	mullionM: number;
	/** Tie: anchor on the cross-beam as share of the span, and landing on the box as share of the projection. */
	tieFrom: number;
	tieTo: number;
	/** Threshold slab overhang in m. */
	slab: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th25 = {
	w: 10,
	d: 10,
	h: 9,
	wall: 0.8,
	jambLow: 2.6,
	jambHigh: 2.0,
	lintelZ: 7.2,
	lowX: 6.4,
	lowZ0: 4.2,
	lowZ1: 5.2,
	roofShare: 0.5,
	project: 6,
	boxD: 6,
	boxY: 1.2,
	boxZ: 4.4,
	band: 0.9,
	bandTop: 0.9,
	ribbon: 1.3,
	mullionM: 0.75,
	tieFrom: 0.75,
	tieTo: 0.25,
	slab: 1.6,
	bearing: 0.55,
	elevation: 0.32,
	zoom: 1
};

const C = {
	sky: look('sky'),
	cream: look('cream-lining', { edge: false }),
	cork: look('cork', { grain: { amount: 0.22, cellM: 0.12 } }),
	steel: look('weathered', { grain: { amount: 0.12, cellM: 0.4 } }),
	beam: look('ironbeam'),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass', edge: false }),
	mullion: look('steel', { edge: false }),
	jamb: look('ironbeam', { edge: false })
};

/** Wall piece in the front plane (y in [y0, y1]) over a convex profile in (x, z). */
function slab(b: Builder, profile: readonly Vec2[], y0: number, y1: number, l = C.sky) {
	return b.extrude(profile, [0, y0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], y1 - y0, l);
}

function body(b: Builder, q: Th25) {
	const { w, d, h, wall: t } = q;
	// Back and left walls, full height.
	b.box(0, w, d - t, d, 0, h, C.sky);
	b.box(0, t, 0, d, 0, h, C.sky);
	// Front left pier with the diagonal jamb, lintel above the opening.
	slab(
		b,
		[
			[0, 0],
			[q.jambLow, 0],
			[q.jambHigh, q.lintelZ],
			[0, q.lintelZ]
		],
		0,
		t
	);
	const roofX = w * q.roofShare;
	slab(
		b,
		[
			[0, q.lintelZ],
			[roofX + 1, q.lintelZ],
			[roofX + 1, h],
			[0, h]
		],
		0,
		t
	);
	// Steel lining on the diagonal jamb.
	b.extrude(
		[
			[q.jambLow, 0],
			[q.jambLow + 0.18, 0],
			[q.jambHigh + 0.18, q.lintelZ],
			[q.jambHigh, q.lintelZ]
		],
		[0, t * 0.2, 0],
		[1, 0, 0],
		[0, 0, 1],
		[0, 1, 0],
		t * 0.9,
		C.jamb
	);
	// Front right low wall with a sloped top.
	slab(
		b,
		[
			[q.lowX, 0],
			[w, 0],
			[w, q.lowZ1],
			[q.lowX, q.lowZ0]
		],
		0,
		t
	);
	// Right wall with the box opening: below, above and behind the cork box.
	const bz0 = q.boxZ;
	const bz1 = q.boxZ + q.band + q.bandTop + q.ribbon;
	b.box(w - t, w, t, d - t, 0, bz0, C.sky);
	b.box(w - t, w, t, d - t, bz1, h, C.sky);
	b.box(w - t, w, q.boxY + q.boxD, d - t, bz0, bz1, C.sky);
	b.box(w - t, w, t, q.boxY, bz0, Math.min(bz1, q.lowZ1), C.sky);
	// Roof: closed over the left share, a rim along the back.
	b.box(0, roofX, t, d, h - t, h, C.sky);
	b.box(roofX, w, d - t * 1.6, d, h - t, h, C.sky);
	// Cream interior: floor and inner faces of back and left walls.
	b.box(t, w - t, t, d - t, 0, 0.5, C.cream);
	b.box(t, w - t, d - t - 0.1, d - t, 0.5, h - t, C.cream);
	b.box(t, t + 0.1, t, d - t, 0.5, h - t, C.cream);
	b.box(t, roofX, t, d - t, h - t - 0.1, h - t, C.cream);
	return bz1;
}

function corkBox(b: Builder, q: Th25, top: number) {
	const x0 = q.w * q.roofShare + 0.4;
	const x1 = q.w + q.project;
	const y0 = q.boxY;
	const y1 = q.boxY + q.boxD;
	const z0 = q.boxZ;
	const zr0 = z0 + q.band;
	const zr1 = zr0 + q.ribbon;
	b.box(x0, x1, y0, y1, z0, zr0, C.cork);
	b.box(x0, x1, y0, y1, zr1, top, C.cork);
	// Core behind the ribbon, set back from the facade.
	const inset = 0.45;
	b.box(x0, x1 - inset, y0 + inset, y1, zr0, zr1, C.cream);
	// Corner ribbon: glass on the front and end faces with thin mullions.
	const wx = q.w;
	b.box(wx, x1 - 0.05, y0 + 0.05, y0 + 0.15, zr0, zr1, C.glass);
	b.box(x1 - 0.15, x1 - 0.05, y0 + 0.05, y1, zr0, zr1, C.glass);
	const r = 0.05;
	for (let x = wx + q.mullionM; x < x1 - 0.1; x += q.mullionM)
		b.box(x - r, x + r, y0 + 0.02, y0 + 0.14, zr0, zr1, C.mullion);
	for (let y = y0; y <= y1 + 0.01; y += q.mullionM)
		b.box(x1 - 0.14, x1 - 0.02, y - r, y + r, zr0, zr1, C.mullion);
	return { x0, x1, y0, y1, top };
}

function steelwork(
	b: Builder,
	q: Th25,
	box: { x0: number; x1: number; y0: number; y1: number; top: number }
) {
	const by = q.d - q.wall * 2.2;
	const bz = q.h - 0.35;
	const xa = q.w * q.roofShare;
	b.beam([xa, by, bz], [q.w, by, bz], 0.4, C.beam);
	const from: Vec3 = [xa + (q.w - xa) * q.tieFrom, by, bz];
	const to: Vec3 = [q.w + q.project * q.tieTo, (box.y0 + box.y1) / 2, box.top];
	b.beam(from, to, 0.3, C.beam);
	// Stepped threshold slab under the front opening.
	const s = q.slab;
	b.box(-0.6, q.lowX + 0.8, -s * 1.5, q.wall + 0.2, 0, 0.22, C.steel);
	b.box(-0.2, q.lowX + 0.4, -s * 1.2, q.wall + 0.2, 0.22, 0.48, C.steel);
	b.box(q.jambLow - 0.4, q.lowX + 0.2, -0.2, q.wall + 1, 0.48, 0.62, C.jamb);
}

export function th25(p: Partial<Th25> = {}, id = 'th-25'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const top = body(b, q);
	const box = corkBox(b, q, top);
	steelwork(b, q, box);
	return {
		id,
		title: 'Sky-blue frame with a suspended cork box',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th25Variants: Record<string, Partial<Th25>> = {
	v1a: { project: 4, roofShare: 0.6, bearing: 0.4 },
	v1b: {},
	v1c: { project: 7, boxD: 5, boxY: 2, h: 10 },
	v1d: {
		jambLow: 3.2,
		jambHigh: 1.6,
		lintelZ: 7.6,
		roofShare: 0.45,
		bearing: 0.65,
		elevation: 0.38
	},
	v1e: { w: 11, d: 9, h: 8.5, project: 6.5, band: 1.1, ribbon: 1.1, tieFrom: 0.85, tieTo: 0.35 },
	// Wild: deep box, steep tie, low frame.
	v1f: {
		h: 7.5,
		boxZ: 3.4,
		project: 8,
		boxD: 7,
		boxY: 0.8,
		tieFrom: 0.5,
		tieTo: 0.5,
		elevation: 0.45
	},
	// Round 2: parents v1e (wide, thick bands) and v1b; lower camera, longer tie.
	v2a: {
		w: 11,
		d: 9,
		h: 8.5,
		project: 6.5,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		tieFrom: 0.8,
		tieTo: 0.45,
		bearing: 0.45,
		elevation: 0.24
	},
	v2b: { project: 7, boxZ: 4.6, bandTop: 1.4, tieTo: 0.4, bearing: 0.5, elevation: 0.26 },
	v2c: {
		w: 11,
		d: 9,
		h: 8.5,
		project: 6.5,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		roofShare: 0.55,
		lowZ1: 5.8,
		tieFrom: 0.7,
		tieTo: 0.5,
		bearing: 0.4,
		elevation: 0.22
	},
	// Wild: a very long cork arm hung at its end from a short body.
	v2d: {
		d: 8,
		project: 10,
		boxD: 5,
		bandTop: 1.3,
		tieFrom: 0.9,
		tieTo: 0.85,
		bearing: 0.5,
		elevation: 0.26
	},
	// Round 3: parents v2a and v2c; taller frame and lower box so the tie drops steeply.
	v3a: {
		w: 11,
		d: 10,
		h: 9.5,
		project: 6,
		boxZ: 4,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		tieFrom: 0.85,
		tieTo: 0.4,
		bearing: 0.45,
		elevation: 0.24
	},
	v3b: {
		w: 11,
		d: 9,
		h: 9.5,
		project: 6.5,
		boxZ: 3.8,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		roofShare: 0.55,
		lowZ1: 5.8,
		tieFrom: 0.7,
		tieTo: 0.5,
		bearing: 0.4,
		elevation: 0.22
	},
	v3c: {
		w: 11,
		d: 10,
		h: 9.5,
		project: 6,
		boxZ: 4,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		tieFrom: 0.85,
		tieTo: 0.4,
		bearing: 0.6,
		elevation: 0.3
	},
	// Wild: wide open top (small roof), short box.
	v3d: {
		w: 11,
		d: 10,
		h: 9.5,
		roofShare: 0.35,
		jambLow: 2.2,
		jambHigh: 1.6,
		project: 5,
		boxZ: 4,
		bandTop: 1.5,
		tieFrom: 0.6,
		tieTo: 0.5,
		bearing: 0.45,
		elevation: 0.28
	},
	// Round 4: parent v3b; a squarer frame, and a slightly more frontal view.
	v4a: {
		w: 11,
		d: 9,
		h: 9.5,
		project: 6.5,
		boxZ: 3.8,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		roofShare: 0.55,
		lowZ1: 5.8,
		tieFrom: 0.7,
		tieTo: 0.5,
		bearing: 0.35,
		elevation: 0.24
	},
	v4b: {
		w: 10,
		d: 10,
		h: 9.5,
		project: 6,
		boxZ: 3.8,
		band: 1.0,
		bandTop: 1.5,
		ribbon: 1.1,
		roofShare: 0.55,
		lowZ1: 5.8,
		tieFrom: 0.7,
		tieTo: 0.5,
		bearing: 0.42,
		elevation: 0.24
	}
};
