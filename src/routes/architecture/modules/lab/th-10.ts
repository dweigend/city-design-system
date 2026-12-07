import type { Vec3 } from '$lib/core/geometry';
import { Builder, look, rng, roundRect, type LabScene, type Look } from './kit';

/** Th-10: open slender steel-frame towers on tall stilts; off-white capsule pods plug into
 * selected bays (some cantilevered), ribbed glass skytubes span between towers, zigzag stairs
 * and hanging greenery. */
export type Th10 = Readonly<{
	/** Towers left to right: x offset, bays in x and y, levels above the stilts. */
	towers: readonly Readonly<{
		x: number;
		nx: number;
		ny: number;
		levels: number;
		lift?: number;
		y?: number;
	}>[];
	bayM: number;
	floorM: number;
	/** Height of the open stilt storey in m. */
	stiltM: number;
	/** Share of bays that receive a capsule. */
	fill: number;
	/** Capsule length as share of the bay, and its section (width, height) in m. */
	podLen: number;
	podW: number;
	podH: number;
	/** Level indices that carry a skytube, and how far tubes run past the outer towers. */
	tubes: readonly number[];
	tubeR: number;
	tubeOut: number;
	/** Number of zigzag flights in front of the second tower. */
	flights: number;
	green: number;
	/** Crown: capsules always fill the top level. */
	crown: boolean;
	/** Fill ramps from fill*ramp at the bottom to fill at the top. */
	ramp: number;
	/** Draw ring beams on every level (true) or only at the stilt top, occupied decks and roof. */
	beams: boolean;
	colSide: number;
	seed: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th10 = {
	towers: [
		{ x: 0, nx: 2, ny: 2, levels: 6 },
		{ x: 13, nx: 1, ny: 2, levels: 6, lift: 2 },
		{ x: 21, nx: 2, ny: 2, levels: 7 },
		{ x: 33, nx: 2, ny: 2, levels: 7 }
	],
	bayM: 4.6,
	floorM: 3.1,
	stiltM: 5,
	fill: 0.55,
	podLen: 1.3,
	podW: 3,
	podH: 2.5,
	tubes: [1, 3],
	tubeR: 1.1,
	tubeOut: 7,
	flights: 3,
	green: 0.35,
	crown: true,
	ramp: 1,
	beams: true,
	colSide: 0.44,
	seed: 10,
	bearing: -0.12,
	elevation: 0.14,
	zoom: 1
};

const C = {
	steel: look('steel', { edge: false }),
	beam: look('metal', { edge: false }),
	deck: look('stone'),
	pod: look('capsule'),
	window: look('tint', { finish: 'gloss', edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	rib: look('steel', { edge: false }),
	leaf: look('leaf', { edge: false }),
	moss: look('moss', { edge: false }),
	pot: look('burnt', { edge: false }),
	tread: look('metal', { edge: false })
};

const ends: Look[] = [
	look('burnt'),
	look('teal'),
	look('deep'),
	look('charcoal', { finish: 'gloss' })
];

type Tower = Th10['towers'][number];

const towerZ = (p: Th10, t: Tower) => p.stiltM + (t.lift ?? 0) * p.floorM;

function frame(b: Builder, p: Th10, t: Tower) {
	const z0 = towerZ(p, t);
	const top = z0 + t.levels * p.floorM;
	const s = p.colSide / 2;
	const y0 = t.y ?? 0;
	for (let i = 0; i <= t.nx; i++)
		for (let j = 0; j <= t.ny; j++) {
			const x = t.x + i * p.bayM;
			const y = y0 + j * p.bayM;
			b.box(x - s, x + s, y - s, y + s, 0, top + 0.6, C.steel);
		}
	for (let l = 0; l <= t.levels; l++) {
		if (!p.beams && l !== 0 && l !== t.levels && l % 2 === 1) continue;
		const z = z0 + l * p.floorM;
		for (let j = 0; j <= t.ny; j++)
			b.box(
				t.x,
				t.x + t.nx * p.bayM,
				y0 + j * p.bayM - 0.1,
				y0 + j * p.bayM + 0.1,
				z - 0.22,
				z,
				C.beam
			);
		for (let i = 0; i <= t.nx; i++) {
			const x = t.x + i * p.bayM;
			b.box(x - 0.1, x + 0.1, y0, y0 + t.ny * p.bayM, z - 0.22, z, C.beam);
		}
	}
}

/** Rounded off-white pod along axis (x or y) with ribbon windows and coloured end panels. */
function pod(
	b: Builder,
	p: Th10,
	c: Vec3,
	axis: 'x' | 'y',
	len: number,
	endLook: Look,
	cockpit: boolean
) {
	const w: Vec3 = axis === 'x' ? [1, 0, 0] : [0, 1, 0];
	const u: Vec3 = axis === 'x' ? [0, 1, 0] : [-1, 0, 0];
	const v: Vec3 = [0, 0, 1];
	const h = p.podH;
	const origin: Vec3 = [c[0] - (w[0] * len) / 2, c[1] - (w[1] * len) / 2, c[2] + h / 2];
	b.extrude(roundRect(p.podW, h, 0.85, 4), origin, u, v, w, len, C.pod);
	// Ribbon windows on both long sides.
	for (const side of [-1, 1]) {
		const o = side * (p.podW / 2 + 0.02);
		b.extrude(
			[
				[o - 0.05, -0.15],
				[o + 0.05, -0.15],
				[o + 0.05, 0.75],
				[o - 0.05, 0.75]
			],
			[origin[0] + w[0] * len * 0.16, origin[1] + w[1] * len * 0.16, origin[2]],
			u,
			v,
			w,
			len * 0.68,
			C.window
		);
	}
	// End panels: coloured rectangle at the start, cockpit glass or colour at the far end.
	const panel = roundRect(p.podW * 0.72, h * 0.66, 0.35, 2);
	b.extrude(
		panel,
		[origin[0] - w[0] * 0.06, origin[1] - w[1] * 0.06, origin[2]],
		u,
		v,
		w,
		0.1,
		endLook
	);
	const far: Vec3 = [origin[0] + w[0] * (len - 0.04), origin[1] + w[1] * (len - 0.04), origin[2]];
	b.extrude(panel, far, u, v, w, 0.1, cockpit ? C.window : endLook);
}

function greenery(
	b: Builder,
	p: Th10,
	x0: number,
	x1: number,
	y: number,
	z: number,
	r: () => number
) {
	const n = Math.max(3, Math.round((x1 - x0) / 0.35));
	for (let i = 0; i < n; i++) {
		if (r() < 0.3) continue;
		const x = x0 + ((x1 - x0) * (i + r())) / n;
		const drop = 0.6 + r() * r() * 4;
		const w = 0.12 + r() * 0.18;
		b.box(x - w, x + w, y - 0.3, y - 0.05, z - drop, z, r() < 0.5 ? C.leaf : C.moss);
		if (r() < 0.5) b.sphere([x, y - 0.2, z - drop], w * 2.2, C.leaf, 6);
	}
	for (let i = 0; i < 3; i++) {
		const x = x0 + (x1 - x0) * (0.2 + 0.3 * i);
		b.column(x, y + 0.6, 0.25, z, z + 0.45, C.pot, 8);
		b.sphere([x, y + 0.6, z + 1.0], 0.55 + r() * 0.3, i % 2 ? C.leaf : C.moss, 7);
	}
}

function pods(b: Builder, p: Th10, t: Tower, r: () => number, ti: number) {
	const z0 = towerZ(p, t);
	for (let l = 0; l < t.levels; l++)
		for (let i = 0; i < t.nx; i++)
			for (let j = 0; j < t.ny; j++) {
				const top = l === t.levels - 1 && p.crown;
				const f = p.fill * (p.ramp + (1 - p.ramp) * (l / Math.max(1, t.levels - 1)));
				if (!top && r() > f) continue;
				const cx = t.x + (i + 0.5) * p.bayM;
				const cy = (t.y ?? 0) + (j + 0.5) * p.bayM;
				const z = z0 + l * p.floorM;
				const axis = r() < 0.5 ? 'x' : 'y';
				const len = p.bayM * p.podLen * (0.85 + r() * 0.35);
				// Cantilever outward on the facade bays.
				const shiftX =
					axis === 'x' ? (i === 0 ? -1 : i === t.nx - 1 ? 1 : 0) * (len - p.bayM) * 0.6 : 0;
				const shiftY = axis === 'y' && j === 0 ? -(len - p.bayM) * 0.7 : 0;
				b.box(
					cx - p.bayM / 2,
					cx + p.bayM / 2,
					cy - p.bayM / 2,
					cy + p.bayM / 2,
					z - 0.05,
					z + 0.12,
					C.deck
				);
				pod(
					b,
					p,
					[cx + shiftX, cy + shiftY, z + 0.12],
					axis,
					len,
					ends[Math.floor(r() * ends.length)],
					r() < 0.35
				);
				if (j === 0 && r() < p.green)
					greenery(b, p, cx - p.bayM / 2, cx + p.bayM / 2, cy - p.bayM / 2 - 0.1 + shiftY, z, r);
				void ti;
			}
}

function skytube(b: Builder, p: Th10, x0: number, x1: number, z: number, y: number) {
	const zc = z + p.tubeR + 0.25;
	b.rod([x0, y, zc], [x1, y, zc], p.tubeR, C.glass, 18);
	b.box(x0, x1, y - p.tubeR * 0.6, y + p.tubeR * 0.6, z, z + 0.25, C.deck);
	for (let x = x0; x <= x1 + 1e-6; x += 1.4)
		b.ring([x, y, zc], [1, 0, 0], p.tubeR + 0.03, 0.07, C.rib, 14);
	b.rod([x0, y, zc + p.tubeR * 0.7], [x1, y, zc + p.tubeR * 0.7], 0.06, C.rib, 6);
}

function stairs(b: Builder, p: Th10, x0: number, flights: number) {
	const run = 4.4;
	const w = 1.3;
	const rise = p.stiltM / 2 + 0.6;
	for (let f = 0; f < flights; f++) {
		const z = f * rise;
		const y = -1.2 - (f % 2) * 0.0;
		const dir = f % 2 === 0 ? 1 : -1;
		const sx = dir > 0 ? x0 : x0 + run;
		b.steps([sx, y - w, z], [dir, 0], run, rise, w, 9, C.tread, 0.08);
		// Stringers and rails.
		for (const yy of [y - w, y])
			b.rod([sx, yy, z + 1.0], [sx + dir * run, yy, z + rise + 1.0], 0.04, C.steel, 6);
		// Landing.
		const lx = dir > 0 ? x0 + run : x0 - 1.4;
		b.box(lx, lx + 1.4, y - w, y, z + rise - 0.12, z + rise, C.tread);
		b.box(lx + 0.6, lx + 0.8, y - w + 0.1, y - w + 0.3, 0, z + rise, C.steel);
	}
}

export function th10(p: Partial<Th10> = {}, id = 'th-10'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const r = rng(q.seed);
	q.towers.forEach((t, i) => {
		frame(b, q, t);
		pods(b, q, t, r, i);
	});
	const y = (q.towers[0].y ?? 0) + q.bayM * 0.5;
	for (const l of q.tubes) {
		const levelZ = (t: Tower) => towerZ(q, t) + l * q.floorM;
		const first = q.towers[0];
		const last = q.towers[q.towers.length - 1];
		skytube(b, q, first.x - q.tubeOut, first.x + 0.3, levelZ(first), y);
		for (let i = 0; i < q.towers.length - 1; i++) {
			const a = q.towers[i];
			const c = q.towers[i + 1];
			if (l >= a.levels || l >= c.levels) continue;
			skytube(b, q, a.x + a.nx * q.bayM - 0.3, c.x + 0.3, Math.max(levelZ(a), levelZ(c)), y);
		}
		skytube(
			b,
			q,
			last.x + last.nx * q.bayM - 0.3,
			last.x + last.nx * q.bayM + q.tubeOut,
			levelZ(last),
			y
		);
	}
	if (q.flights > 0 && q.towers[2]) stairs(b, q, q.towers[2].x - 2, q.flights);
	if (q.flights > 0) stairs(b, q, q.towers[0].x + 1.5, 2);
	return {
		id,
		title: 'Plug-in capsule towers with skytubes',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th10Variants: Record<string, Partial<Th10>> = {
	v1a: { fill: 0.4, green: 0, flights: 0, tubes: [] },
	v1b: {},
	v1c: { fill: 0.7, seed: 3 },
	v1d: { stiltM: 7, podLen: 1.5, seed: 7 },
	v1e: {
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 17, nx: 3, ny: 2, levels: 7 }
		],
		tubes: [1, 3, 5]
	},
	v1f: { bearing: -0.4, elevation: 0.3, fill: 0.6, seed: 21 },
	// Round 2: parents v1b and v1d; bigger pods, sparse stilt level, lighter frame.
	v2a: {
		podW: 3.5,
		podH: 2.8,
		floorM: 3.2,
		podLen: 1.45,
		ramp: 0.25,
		fill: 0.8,
		beams: false,
		colSide: 0.32,
		green: 0.3
	},
	v2b: {
		podW: 3.5,
		podH: 2.8,
		floorM: 3.2,
		podLen: 1.5,
		ramp: 0.2,
		fill: 0.85,
		beams: false,
		colSide: 0.32,
		stiltM: 7,
		seed: 7,
		green: 0.3
	},
	v2c: {
		podW: 3.5,
		podH: 2.8,
		floorM: 3.2,
		podLen: 1.45,
		ramp: 0.25,
		fill: 0.8,
		beams: false,
		colSide: 0.32,
		green: 0.3,
		stiltM: 6,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 15, nx: 1, ny: 1, levels: 6, lift: 2, y: 4 },
			{ x: 24, nx: 2, ny: 2, levels: 7, y: -1 },
			{ x: 36, nx: 2, ny: 2, levels: 7, lift: 1 }
		]
	},
	// Wild: two dense clusters, wide gap, long tubes on three levels, seen slightly from the left.
	v2d: {
		podW: 3.5,
		podH: 2.8,
		floorM: 3.2,
		podLen: 1.5,
		ramp: 0.15,
		fill: 0.9,
		beams: false,
		colSide: 0.32,
		green: 0.35,
		stiltM: 6,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 7 },
			{ x: 9.2, nx: 1, ny: 2, levels: 7, lift: 2, y: 3 },
			{ x: 24, nx: 2, ny: 2, levels: 7, lift: 1 },
			{ x: 33.2, nx: 2, ny: 2, levels: 6, y: -2 }
		],
		tubes: [1, 3],
		bearing: -0.25
	},
	// Round 3: parents v2d (two clusters) and v2a; fatter pods nearly fill the bays.
	v3a: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.55,
		ramp: 0.15,
		fill: 0.92,
		beams: false,
		colSide: 0.3,
		green: 0.4,
		stiltM: 6,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 8.4, nx: 1, ny: 2, levels: 7, lift: 1, y: 3 },
			{ x: 22, nx: 2, ny: 2, levels: 7, lift: 1 },
			{ x: 30.4, nx: 2, ny: 2, levels: 6, y: -2 }
		],
		tubes: [1, 3],
		bearing: -0.25,
		zoom: 1.1
	},
	v3b: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.55,
		ramp: 0.15,
		fill: 0.92,
		beams: false,
		colSide: 0.3,
		green: 0.4,
		stiltM: 6,
		seed: 4,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6, lift: 1 },
			{ x: 8.4, nx: 1, ny: 2, levels: 7, lift: 2, y: 3 },
			{ x: 23, nx: 2, ny: 2, levels: 7, lift: 1 },
			{ x: 31.4, nx: 2, ny: 2, levels: 7, y: -2 }
		],
		tubes: [1, 4],
		bearing: -0.2,
		elevation: 0.1,
		zoom: 1.1
	},
	v3c: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.5,
		ramp: 0.2,
		fill: 0.85,
		beams: false,
		colSide: 0.3,
		green: 0.35,
		stiltM: 6,
		seed: 12,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 13, nx: 1, ny: 2, levels: 6, lift: 2, y: 3 },
			{ x: 21, nx: 2, ny: 2, levels: 7 },
			{ x: 29.4, nx: 2, ny: 2, levels: 7, lift: 1, y: -2 }
		],
		tubes: [1, 3],
		bearing: -0.25,
		zoom: 1.1
	},
	// Round 4: v3c with tubes on three levels; v4b re-seeded; v4c v3a with v3c's greenery and seed.
	v4a: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.5,
		ramp: 0.2,
		fill: 0.85,
		beams: false,
		colSide: 0.3,
		green: 0.35,
		stiltM: 6,
		seed: 12,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 13, nx: 1, ny: 2, levels: 6, lift: 2, y: 3 },
			{ x: 21, nx: 2, ny: 2, levels: 7 },
			{ x: 29.4, nx: 2, ny: 2, levels: 7, lift: 1, y: -2 }
		],
		tubes: [1, 3, 5],
		tubeOut: 9,
		bearing: -0.22,
		elevation: 0.1,
		zoom: 1.05
	},
	v4b: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.5,
		ramp: 0.2,
		fill: 0.85,
		beams: false,
		colSide: 0.3,
		green: 0.4,
		stiltM: 6,
		seed: 31,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 13, nx: 1, ny: 2, levels: 6, lift: 2, y: 3 },
			{ x: 21, nx: 2, ny: 2, levels: 7 },
			{ x: 29.4, nx: 2, ny: 2, levels: 7, lift: 1, y: -2 }
		],
		tubes: [1, 3],
		tubeOut: 9,
		bearing: -0.22,
		elevation: 0.1,
		zoom: 1.05
	},
	v4c: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.55,
		ramp: 0.15,
		fill: 0.92,
		beams: false,
		colSide: 0.3,
		green: 0.35,
		stiltM: 6,
		seed: 12,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 8.4, nx: 1, ny: 2, levels: 7, lift: 1, y: 3 },
			{ x: 22, nx: 2, ny: 2, levels: 7, lift: 1 },
			{ x: 30.4, nx: 2, ny: 2, levels: 6, y: -2 }
		],
		tubes: [1, 3],
		tubeOut: 9,
		bearing: -0.22,
		elevation: 0.1,
		zoom: 1.05
	},
	// Wild: three clusters staggered in depth, higher view.
	v3d: {
		bayM: 4.2,
		podW: 3.8,
		podH: 2.9,
		floorM: 3.2,
		podLen: 1.55,
		ramp: 0.15,
		fill: 0.92,
		beams: false,
		colSide: 0.3,
		green: 0.4,
		stiltM: 6,
		seed: 9,
		towers: [
			{ x: 0, nx: 2, ny: 2, levels: 6 },
			{ x: 15, nx: 2, ny: 1, levels: 7, lift: 2, y: 5 },
			{ x: 29, nx: 2, ny: 2, levels: 7, y: -1 }
		],
		tubes: [1, 3, 5],
		bearing: -0.3,
		elevation: 0.22,
		zoom: 1.1
	}
};
