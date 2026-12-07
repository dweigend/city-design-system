import type { Vec3 } from '$lib/core/geometry';
import { Builder, add, look, rng, type LabScene, type Look } from './kit';

/** Th-08: an offset metabolist ensemble: two ring-banded drum towers and a chamfered slab at the
 * back, a monumental cantilevered T-head on twin piers wrapped in burnt-orange bands on the right,
 * stepped white cockpit pods and a banded drum pod on stilts in front, all linked on two levels by
 * ribbed glass tubes. */
export type Th08 = Readonly<{
	/** Drum tower radii and heights in m. */
	drumR: number;
	drum1H: number;
	drum2H: number;
	/** Ring band height (solid + window) in m and window share. */
	bandM: number;
	windowShare: number;
	slabH: number;
	/** T-head: pier height, head height, head span (x) in m. */
	pierH: number;
	headH: number;
	headSpan: number;
	/** Count of burnt-orange collars around the head. */
	collars: number;
	/** Front pod drum radius and lift in m. */
	podR: number;
	podLift: number;
	/** Number of stepped cockpit pods (0..3). */
	cockpits: number;
	/** Scale of the cockpit pods. */
	cockpitK: number;
	/** Shift of the T-head centre to the left (towards the slab) in m. */
	headShift: number;
	/** Tube levels in m. */
	tubeLow: number;
	tubeHigh: number;
	tubeR: number;
	green: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th08 = {
	drumR: 6,
	drum1H: 26,
	drum2H: 32,
	bandM: 2.2,
	windowShare: 0.4,
	slabH: 40,
	pierH: 30,
	headH: 12,
	headSpan: 34,
	collars: 2,
	podR: 6,
	podLift: 7,
	cockpits: 3,
	cockpitK: 1,
	headShift: 0,
	tubeLow: 13,
	tubeHigh: 24,
	tubeR: 1.1,
	green: 0.6,
	bearing: -0.45,
	elevation: 0.45,
	zoom: 1
};

const C = {
	pale: look('stone'),
	concrete: look('concrete'),
	window: look('ringdark', { finish: 'gloss', edge: false }),
	head: look('head'),
	band: look('band'),
	white: look('white'),
	red: look('red'),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	rib: look('steel', { edge: false }),
	rail: look('steel', { edge: false }),
	hole: look('porthole', { finish: 'gloss', edge: false }),
	leaf: look('leaf', { edge: false }),
	navy: look('navy', { edge: false })
};

/** Ring-banded cylinder: alternating solid rings and recessed dark window bands. */
function drum(
	b: Builder,
	p: Th08,
	x: number,
	y: number,
	r: number,
	z0: number,
	z1: number,
	solid: Look = C.pale
) {
	const win = p.bandM * p.windowShare;
	for (let z = z0; z < z1 - 0.01; z += p.bandM) {
		const top = Math.min(z1, z + p.bandM);
		b.column(x, y, r, z, Math.min(top, z + p.bandM - win), solid, 32);
		if (top - z > p.bandM - win) b.column(x, y, r - 0.35, z + p.bandM - win, top, C.window, 32);
	}
	b.column(x, y, r + 0.2, z1, z1 + 0.6, solid, 32);
}

function antenna(b: Builder, at: Vec3, h: number) {
	b.rod(at, add(at, [0, 0, h]), 0.12, C.rail, 6);
	b.sphere(add(at, [1.6, 0.8, 1.2]), 1, C.white, 10);
	b.sphere(add(at, [-1.8, -0.5, 0.9]), 0.8, C.white, 10);
}

function backTowers(b: Builder, p: Th08) {
	// Left drum: two stacked drums with a slimmer neck.
	drum(b, p, -24, 10, p.drumR - 0.5, 0, p.drum1H * 0.48);
	b.column(-24, 10, p.drumR - 1.8, p.drum1H * 0.48, p.drum1H * 0.55, C.window, 24);
	drum(b, p, -24, 10, p.drumR, p.drum1H * 0.55, p.drum1H);
	antenna(b, [-24, 10, p.drum1H + 0.6], 9);
	// Centre drum on a flared faceted collar.
	b.cone([-9, 17, 0], [-9, 17, 8], p.drumR + 4, p.drumR + 0.6, C.pale, 10);
	b.column(-9, 17, p.drumR + 0.6, 8, 9, C.pale, 32);
	drum(b, p, -9, 17, p.drumR, 9, p.drum2H);
	antenna(b, [-9, 17, p.drum2H + 0.6], 11);
	// Chamfered slab with stacked recessed windows.
	const ch = 2;
	b.prism(
		[
			[3 + ch, 14],
			[13 - ch, 14],
			[13, 14 + ch],
			[13, 24],
			[3, 24],
			[3, 14 + ch]
		],
		0,
		p.slabH,
		C.pale
	);
	b.box(4.5, 11.5, 15, 23, p.slabH, p.slabH + 3, C.pale);
	for (let z = 3; z < p.slabH - 2; z += 3.2)
		for (const x of [5, 8, 11]) b.box(x - 1, x + 1, 13.7, 14.2, z, z + 1.8, C.window);
	b.rod([8, 19, p.slabH + 3], [8, 19, p.slabH + 9], 0.1, C.rail, 6);
}

function tHead(b: Builder, p: Th08) {
	const cx = 26;
	// Plinth and twin piers.
	b.box(cx - 10, cx + 12, 0, 20, 0, 1.6, C.pale);
	b.box(cx - 5, cx + 1, 6, 15, 1.6, p.pierH, C.concrete);
	b.box(cx + 2, cx + 7, 7, 14, 1.6, p.pierH, C.concrete);
	b.steps([cx - 9, 1, 1.6], [1, 0], 6, 6, 3, 10, C.pale, 0.4, true);
	// Head with orange collars.
	const x0 = cx + 2 - p.headShift - p.headSpan / 2;
	const x1 = cx + 2 - p.headShift + p.headSpan / 2;
	const z0 = p.pierH;
	const z1 = p.pierH + p.headH;
	b.box(x0, x1, 4, 17, z0, z1, C.head);
	b.box(x0 + 2, x1 - 2, 5, 16, z1, z1 + 1.5, C.head);
	const span = x1 - x0;
	for (let i = 0; i < p.collars; i++) {
		const x = x0 + span * ((i + 1) / (p.collars + 1));
		b.box(x - 1.6, x + 1.6, 3.4, 17.6, z0 - 0.6, z1 + 0.6, C.band);
	}
	// Lower band and end details.
	b.box(x0 - 0.2, x1 + 0.2, 3.6, 17.4, z0 - 0.2, z0 + 1.6, C.band);
	for (const x of [x0 + 4, x0 + 9, x1 - 9, x1 - 4])
		b.porthole([x, 4, z0 + 7], [0, -1, 0], 0.9, C.pale, C.hole);
	b.pill([x1 - 1, 10, z0 + 5], [x1 + 3, 10, z0 + 5], 1.2, C.white);
	for (const x of [cx - 2, cx + 4]) {
		b.box(x - 1.4, x + 1.4, 9, 12, z1 + 1.5, z1 + 5, C.band);
		b.rod([x, 10.5, z1 + 5], [x, 10.5, z1 + 12], 0.1, C.rail, 6);
	}
}

/** White cockpit pod: rounded box with a sloped glazed nose and red end accent. */
function cockpit(b: Builder, x: number, y: number, z: number, len: number, k: number) {
	const [w, h] = [6 * k, 4.5 * k];
	b.roundBox(x, y, len, w, 2.2 * k, z, z + h, C.white);
	b.extrude(
		[
			[0, 0],
			[3 * k, 0],
			[0, h * 0.8]
		],
		[x - len / 2, y - w * 0.46, z + 0.4],
		[-1, 0, 0],
		[0, 0, 1],
		[0, 1, 0],
		w * 0.92,
		C.white
	);
	b.box(
		x - len / 2 - 2.4 * k,
		x - len / 2 - 0.4,
		y - w * 0.48,
		y + w * 0.48,
		z + 0.6,
		z + 1.6 * k,
		C.window
	);
	b.box(
		x + len / 2 - 1.6,
		x + len / 2 + 0.2,
		y - w * 0.52,
		y + w * 0.52,
		z + 0.6,
		z + h * 0.86,
		C.red
	);
	b.box(
		x - 2 * k,
		x + 1.5 * k,
		y - w / 2 - 0.05,
		y - w / 2 + 0.1,
		z + h * 0.35,
		z + h * 0.85,
		C.window
	);
}

function frontPods(b: Builder, p: Th08) {
	const spots: [number, number, number, number][] = [
		[-28, -3, 5, 11],
		[-19, -15, 3, 12],
		[-20, -5, 11, 10]
	];
	for (const [x, y, z, len] of spots.slice(0, p.cockpits)) {
		cockpit(b, x, y, z, len * p.cockpitK, p.cockpitK);
		for (const dx of [-len / 2 + 1, len / 2 - 1])
			for (const dy of [-2, 2]) b.beam([x + dx, y + dy, 0], [x + dx, y + dy, z], 0.4, C.rail);
	}
	// Low central block with a rooftop garden.
	b.box(-10, 4, -12, 4, 0, 8, C.pale);
	b.box(-9, 3, -12.3, -12, 1.5, 6.5, C.window);
	b.box(-10.3, 4.3, -12.3, 4.3, 8, 8.6, C.white);
	const r = rng(8);
	for (let i = 0; i < 9 * p.green; i++) {
		const [x, y] = [-8 + r() * 10, -10 + r() * 12];
		b.sphere([x, y, 9.4], 0.9, C.leaf, 8);
	}
	// Middle stacked box behind.
	b.box(-6, 6, -2, 10, 8, 16, C.white);
	b.box(-6.3, 6.3, -2.3, 10.3, 11, 13, C.window);
	// Banded drum pod on stilts in front of the T-head.
	const px = 10;
	const py = -6;
	for (let i = 0; i < 6; i++) {
		const a = (i / 6) * Math.PI * 2;
		b.column(
			px + Math.cos(a) * p.podR * 0.55,
			py + Math.sin(a) * p.podR * 0.55,
			0.7,
			0,
			p.podLift,
			C.concrete,
			10
		);
	}
	const top = p.podLift + 10;
	drum(b, { ...p, bandM: 2.5, windowShare: 0.35 }, px, py, p.podR, p.podLift, top, C.white);
	b.column(px, py, p.podR * 0.55, top + 0.6, top + 2.4, C.white, 24);
	b.column(px, py, p.podR * 0.45, top + 2.4, top + 2.6, C.window, 24);
	for (const a of [-2.2, -1.6, -1.0]) {
		const n: Vec3 = [Math.cos(a), Math.sin(a), 0];
		b.porthole([px + n[0] * p.podR, py + n[1] * p.podR, top - 1.6], n, 0.7, C.white, C.hole);
	}
	b.ring([px, py, p.podLift + 1], [0, 0, 1], p.podR + 0.1, 0.25, C.navy, 32);
}

function tubes(b: Builder, p: Th08) {
	const low = p.tubeLow;
	const high = p.tubeHigh;
	const paths: Vec3[][] = [
		[
			[-20, 8, high],
			[-14, 13, high]
		],
		[
			[-4, 17, high + 2],
			[3, 18, high + 2]
		],
		[
			[-20, 6, low + 4],
			[-6, 2, low]
		],
		[
			[6, 2, low],
			[10, -1, low]
		],
		[
			[15, -4, low + 2],
			[21, 4, low + 2]
		],
		[
			[-14, -8, low - 1],
			[-6, -6, low - 1]
		],
		[
			[13, 18, high],
			[19, 12, high]
		]
	];
	for (const path of paths) b.ribbed(path, p.tubeR, C.glass, C.rib, 1.3);
	// Ground-level blue pipe loop.
	b.tube(
		[
			[-4, -14, 1.2],
			[6, -14, 1.2],
			[6, -18, 3],
			[14, -18, 3]
		],
		0.5,
		look('pipe', { edge: false }),
		10
	);
}

export function th08(p: Partial<Th08> = {}, id = 'th-08'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	backTowers(b, q);
	tHead(b, q);
	frontPods(b, q);
	tubes(b, q);
	return {
		id,
		title: 'Metabolist T-head ensemble',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th08Variants: Record<string, Partial<Th08>> = {
	v1a: { cockpits: 0, collars: 0, green: 0 },
	v1b: {},
	v1c: { pierH: 26, headH: 14, headSpan: 38, collars: 3 },
	v1d: { drumR: 7, bandM: 1.8, windowShare: 0.45, slabH: 44 },
	v1e: { bearing: -0.7, elevation: 0.5 },
	v1f: { bearing: -0.2, elevation: 0.38, podR: 7, podLift: 9 },
	// Round 2: parents v1b and v1f (bigger drum pod, lower view).
	v2a: { cockpitK: 1.3, headSpan: 40, headShift: 4, zoom: 1.2, bearing: -0.35, elevation: 0.42 },
	v2b: {
		cockpitK: 1.3,
		headSpan: 40,
		headShift: 4,
		podR: 7,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.38,
		drum1H: 30,
		drum2H: 36,
		zoom: 1.2
	},
	v2c: {
		cockpitK: 1.4,
		headSpan: 42,
		headShift: 6,
		headH: 13,
		collars: 3,
		bandM: 1.8,
		zoom: 1.2,
		bearing: -0.35,
		elevation: 0.42
	},
	// Wild: squat piers, giant head, fat drums.
	v2d: {
		pierH: 22,
		headH: 16,
		headSpan: 46,
		headShift: 8,
		drumR: 7.5,
		drum1H: 34,
		drum2H: 40,
		slabH: 48,
		cockpitK: 1.5,
		zoom: 1.15
	},
	// Round 3: parents v2b (tall drums, big pod) and v2c (three collars).
	v3a: {
		cockpitK: 1.3,
		headSpan: 40,
		headShift: 4,
		podR: 7,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.38,
		drum1H: 30,
		drum2H: 36,
		zoom: 1.1
	},
	v3b: {
		cockpitK: 1.3,
		headSpan: 42,
		headShift: 6,
		collars: 3,
		podR: 7,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.38,
		drum1H: 30,
		drum2H: 36,
		zoom: 1.1
	},
	v3c: {
		cockpitK: 1.5,
		headSpan: 40,
		headShift: 4,
		podR: 7,
		podLift: 9,
		drumR: 6.5,
		tubeR: 1.3,
		bearing: -0.25,
		elevation: 0.42,
		drum1H: 30,
		drum2H: 36,
		zoom: 1.1
	},
	// Wild: head slides far left over the slab, four collars.
	v3d: {
		cockpitK: 1.3,
		headSpan: 48,
		headShift: 12,
		collars: 4,
		podR: 7,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.38,
		drum1H: 30,
		drum2H: 36,
		zoom: 1.05
	},
	// Round 4: parent v3b; thicker tubes, larger front pods.
	v4a: {
		cockpitK: 1.3,
		headSpan: 42,
		headShift: 6,
		collars: 3,
		podR: 7,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.42,
		drum1H: 30,
		drum2H: 36,
		tubeR: 1.4,
		zoom: 1.1
	},
	v4b: {
		cockpitK: 1.5,
		headSpan: 42,
		headShift: 6,
		collars: 3,
		podR: 7.5,
		podLift: 9,
		bearing: -0.25,
		elevation: 0.42,
		drum1H: 30,
		drum2H: 36,
		tubeR: 1.4,
		zoom: 1.1
	}
};
