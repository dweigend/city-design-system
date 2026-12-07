import type { Vec3 } from '$lib/core/geometry';
import { Builder, add, look, scale, sub, type LabScene } from './kit';

/** Th-17: a tilted pale steel-blue A-frame gantry rising from a wide conical plinth skirt; a
 * dark faceted observation sphere hangs near the apex, a tilted conical fairing hangs down the
 * right, and two cantilevered decks (the lower one ringed by a mustard truss band) hang from
 * the frame. */
export type Th17 = Readonly<{
	/** Base deck radius and skirt radii/height in m. */
	baseR: number;
	skirtR0: number;
	skirtR1: number;
	skirtH: number;
	/** Apex height in m and lean of the frame to the left (apex x offset) in m. */
	apexZ: number;
	lean: number;
	/** Spread of the frame legs at their feet in m. */
	spread: number;
	legM: number;
	sphereR: number;
	/** Fairing radii (top, bottom) and its hang length in m. */
	fairTop: number;
	fairBottom: number;
	fairLen: number;
	/** Deck heights and radii in m. */
	deckLow: number;
	deckHigh: number;
	deckR: number;
	trussH: number;
	/** Facet count of the sphere (low = more faceted). */
	facets: number;
	stairs: boolean;
	/** Width of the front skirt stair in m. */
	stairW: number;
	/** Upper deck radius as a share of deckR and its x offset in m. */
	upperShare: number;
	upperX: number;
	/** Second left leg parallel to the outer one, forming a ladder truss. */
	twinLeg: boolean;
	sideCone: boolean;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th17 = {
	baseR: 19,
	skirtR0: 14,
	skirtR1: 4.5,
	skirtH: 11,
	apexZ: 50,
	lean: -6,
	spread: 18,
	legM: 1.3,
	sphereR: 5.2,
	fairTop: 2.6,
	fairBottom: 6.8,
	fairLen: 18,
	deckLow: 21,
	deckHigh: 31,
	deckR: 9,
	trussH: 1.8,
	facets: 10,
	stairs: true,
	stairW: 3.2,
	upperShare: 0.7,
	upperX: -4.5,
	twinLeg: false,
	sideCone: true,
	bearing: -0.08,
	elevation: 0.12,
	zoom: 1
};

const C = {
	deck: look('stone'),
	skirt: look('skirt'),
	gantry: look('gantry'),
	shroud: look('shroud'),
	sphere: look('orb'),
	white: look('white'),
	hole: look('dark', { edge: false }),
	core: look('tint'),
	truss: look('truss'),
	rail: look('steel', { edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	tread: look('white', { edge: false })
};

function plinth(b: Builder, p: Th17) {
	// Low wide base deck with a glazed ground floor band.
	b.column(0, 0, p.baseR, 0, 0.8, C.deck, 40);
	b.column(0, 0, p.skirtR0 + 1.6, 0.8, 3.6, C.glass, 32);
	b.column(0, 0, p.skirtR0 + 2.2, 3.6, 4.2, C.deck, 40);
	b.cone([0, 0, 4.2], [0, 0, 4.2 + p.skirtH], p.skirtR0, p.skirtR1, C.skirt, 36);
	if (p.sideCone)
		b.cone([p.skirtR0 + 0.5, -3, 4.2], [p.skirtR0 + 0.5, -3, 10.5], 4.8, 1.2, C.skirt, 24);
	if (!p.stairs) return;
	// Diagonal stair cut into the front of the skirt, climbing to the right.
	const z0 = 4.2;
	b.steps(
		[3, -p.skirtR0 - 1, z0],
		[0.45, 0.89],
		p.skirtH * 0.9,
		p.skirtH * 0.75,
		p.stairW,
		16,
		C.tread,
		0.4,
		true
	);
	// Small stair on the left skirt.
	b.steps([-10, -9.5, z0], [0.45, 0.89], 5, 4, 1.4, 8, C.tread, 0.3, true);
}

/** Point along a leg from foot to apex at share t. */
const along = (a: Vec3, c: Vec3, t: number): Vec3 => add(a, scale(sub(c, a), t));

function gantry(b: Builder, p: Th17) {
	const apexL: Vec3 = [p.lean - 1.6, 0, p.apexZ];
	const apexR: Vec3 = [p.lean + 1.6, 0, p.apexZ - 1];
	const footL: Vec3 = [-p.spread * 0.6, 1.5, 12];
	const footR: Vec3 = [p.spread * 0.45, 1.5, 4.2 + p.skirtH];
	const footM: Vec3 = [-p.spread * 0.15, 3, 4.2 + p.skirtH];
	b.beam(footL, apexL, p.legM, C.gantry);
	if (p.twinLeg) {
		const off: Vec3 = [2.6, 0, -1];
		b.beam(
			add(footL, off),
			along(add(footL, off), add(apexL, [1.6, 0, -2]), 0.92),
			p.legM * 0.7,
			C.gantry
		);
		for (let t = 0.12; t < 0.9; t += 0.12)
			b.beam(along(footL, apexL, t), add(along(footL, apexL, t), [2.6, 0, -1]), 0.35, C.gantry);
	}
	b.beam(footR, apexR, p.legM * 1.2, C.gantry);
	b.beam(footM, along(footR, apexR, 0.55), p.legM * 0.8, C.gantry);
	// Apex head: crossbar, box and masts.
	b.beam(add(apexL, [-1, 0, 0]), add(apexR, [1, 0, 1]), p.legM * 1.3, C.gantry);
	b.box(p.lean - 1.4, p.lean + 2.2, -1.6, 1.6, p.apexZ - 0.4, p.apexZ + 2.4, C.white);
	b.rod([p.lean + 1, 0, p.apexZ + 2.4], [p.lean + 1.6, 0, p.apexZ + 7], 0.12, C.rail, 6);
	b.rod([p.lean - 0.6, 0, p.apexZ + 2.4], [p.lean - 1.4, 0, p.apexZ + 5], 0.1, C.rail, 6);
	// Mid crossbar between the outer legs.
	b.beam(along(footL, apexL, 0.4), along(footR, apexR, 0.42), p.legM * 0.8, C.gantry);
	return { footL, apexL, footR, apexR };
}

function sphere(b: Builder, p: Th17, at: Vec3) {
	b.sphere(at, p.sphereR, C.sphere, p.facets);
	b.disc(add(at, [0.6, -p.sphereR + 0.2, -1.2]), [0, 1, 0], 1.25, 0.3, C.white, 20);
	b.disc(add(at, [0.6, -p.sphereR + 0.05, -1.2]), [0, 1, 0], 0.85, 0.3, C.hole, 20);
	// Boxy hatch on the left of the sphere.
	b.box(at[0] - p.sphereR - 2, at[0] - p.sphereR + 1.2, -1.4, 1.4, at[2] + 0.8, at[2] + 3, C.white);
	b.box(
		at[0] - p.sphereR - 1.6,
		at[0] - p.sphereR + 1,
		-1.2,
		1.2,
		at[2] - 1.4,
		at[2] + 0.6,
		C.white
	);
}

function fairing(b: Builder, p: Th17, top: Vec3) {
	const dir: Vec3 = [0.36, -0.1, -0.93];
	const bottom = add(top, scale(dir, p.fairLen));
	b.cone(top, bottom, p.fairTop, p.fairBottom, C.shroud, 32);
	b.ring(bottom, dir, p.fairBottom + 0.1, 0.3, C.white, 32);
	b.disc(
		add(along(top, bottom, 0.55), [0, -p.fairBottom * 0.7, 0]),
		[0, 1, 0],
		0.3,
		0.2,
		C.hole,
		10
	);
	// Dark core column under the fairing.
	b.column(bottom[0] - 2, 0, 2.2, 4.2 + p.skirtH, bottom[2], C.core, 20);
}

function deck(b: Builder, p: Th17, cx: number, z: number, r: number, truss: boolean) {
	b.column(cx, 0, r, z - 0.6, z, C.deck, 36);
	b.cone([cx, 0, z - 0.6], [cx, 0, z - 2.2], r * 0.92, r * 0.45, C.deck, 30);
	b.ring([cx, 0, z + 1.1], [0, 0, 1], r - 0.1, 0.06, C.rail, 36);
	for (let i = 0; i < 28; i++) {
		const a = (i / 28) * Math.PI * 2;
		const [x, y] = [cx + Math.cos(a) * (r - 0.1), Math.sin(a) * (r - 0.1)];
		b.box(x - 0.05, x + 0.05, y - 0.05, y + 0.05, z, z + 1.1, C.rail);
	}
	if (!truss) return;
	// Mustard truss band ringing below the lower deck, with dark vertical panels.
	const zt = z - 0.6;
	b.column(cx, 0, r * 0.95, zt - p.trussH, zt, C.truss, 40);
	for (let i = 0; i < 24; i++) {
		const a = -Math.PI / 2 + ((i - 12) / 24) * Math.PI * 1.3;
		const [x, y] = [cx + Math.cos(a) * r * 0.955, Math.sin(a) * r * 0.955];
		b.box(x - 0.08, x + 0.08, y - 0.08, y + 0.08, zt - p.trussH, zt, C.hole);
	}
}

function legStair(b: Builder, foot: Vec3, apex: Vec3) {
	const n = 22;
	for (let i = 0; i < n; i++) {
		const q = along(foot, apex, 0.05 + (0.5 * i) / n);
		b.box(q[0] - 0.9, q[0] + 0.2, -2.2, -1.0, q[2] - 0.08, q[2], C.tread);
	}
	const a = along(foot, apex, 0.05);
	const c = along(foot, apex, 0.55);
	b.rod(add(a, [-0.9, -2.2, 1]), add(c, [-0.9, -2.2, 1]), 0.06, C.rail, 6);
}

export function th17(p: Partial<Th17> = {}, id = 'th-17'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	plinth(b, q);
	const { footL, apexL, footR, apexR } = gantry(b, q);
	sphere(b, q, [q.lean - 1, -1.5, q.apexZ - 8]);
	fairing(b, q, along(footR, apexR, 0.86));
	deck(b, q, -1.5, q.deckLow, q.deckR, true);
	deck(b, q, q.upperX, q.deckHigh, q.deckR * q.upperShare, false);
	if (q.stairs) legStair(b, footL, apexL);
	return {
		id,
		title: 'Tilted gantry on a conical plinth',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.95, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th17Variants: Record<string, Partial<Th17>> = {
	v1a: { stairs: false, sideCone: false, facets: 16 },
	v1b: {},
	v1c: { lean: -9, apexZ: 54, fairLen: 21 },
	v1d: { skirtR0: 17, skirtR1: 6, skirtH: 9, spread: 22 },
	v1e: { sphereR: 6.5, facets: 8, deckLow: 19, deckHigh: 29 },
	v1f: { bearing: -0.4, elevation: 0.2, fairBottom: 8 },
	// Round 2: parents v1c (stronger lean) and v1d (wide skirt).
	v2a: {
		skirtR0: 17,
		skirtR1: 6,
		skirtH: 9,
		spread: 22,
		lean: -8,
		apexZ: 54,
		fairLen: 20,
		baseR: 22,
		elevation: 0.07
	},
	v2b: {
		skirtR0: 18,
		skirtR1: 5,
		skirtH: 10,
		spread: 22,
		lean: -9,
		apexZ: 54,
		fairLen: 21,
		baseR: 23,
		deckR: 10.5,
		elevation: 0.07
	},
	v2c: {
		skirtR0: 17,
		skirtR1: 6,
		skirtH: 9,
		spread: 24,
		lean: -7,
		apexZ: 52,
		sphereR: 6,
		facets: 9,
		deckLow: 20,
		deckHigh: 30,
		baseR: 22,
		elevation: 0.07,
		bearing: -0.2
	},
	// Wild: very low, steep tent skirt, frame lean exaggerated.
	v2d: {
		skirtR0: 20,
		skirtR1: 3,
		skirtH: 14,
		spread: 26,
		lean: -12,
		apexZ: 56,
		fairLen: 22,
		fairBottom: 7.5,
		baseR: 24,
		elevation: 0.04
	},
	// Round 3: parents v2b and v2d; bold legs, ladder-truss left leg, big upper deck, wide stair.
	v3a: {
		skirtR0: 18,
		skirtR1: 5,
		skirtH: 10,
		spread: 22,
		lean: -9,
		apexZ: 54,
		fairLen: 19,
		fairBottom: 6.2,
		baseR: 23,
		deckR: 10.5,
		elevation: 0.07,
		legM: 2,
		twinLeg: true,
		upperShare: 0.85,
		upperX: -6,
		stairW: 4.5,
		zoom: 1.2
	},
	v3b: {
		skirtR0: 20,
		skirtR1: 3.5,
		skirtH: 13,
		spread: 26,
		lean: -11,
		apexZ: 56,
		fairLen: 20,
		fairBottom: 6.5,
		baseR: 24,
		elevation: 0.05,
		legM: 2,
		twinLeg: true,
		upperShare: 0.85,
		upperX: -6.5,
		stairW: 4.5,
		deckLow: 23,
		deckHigh: 33,
		zoom: 1.2
	},
	v3c: {
		skirtR0: 18,
		skirtR1: 5,
		skirtH: 10,
		spread: 22,
		lean: -9,
		apexZ: 54,
		fairLen: 19,
		fairBottom: 6.2,
		baseR: 23,
		deckR: 10.5,
		elevation: 0.1,
		bearing: -0.25,
		legM: 2.2,
		twinLeg: true,
		upperShare: 0.9,
		upperX: -6,
		stairW: 5,
		sphereR: 6,
		facets: 9,
		zoom: 1.2
	},
	// Round 4: v3b framed whole, slightly lighter orb; v4b adds a larger upper deck.
	v4a: {
		skirtR0: 20,
		skirtR1: 3.5,
		skirtH: 13,
		spread: 26,
		lean: -11,
		apexZ: 56,
		fairLen: 20,
		fairBottom: 6.5,
		baseR: 24,
		elevation: 0.05,
		legM: 2,
		twinLeg: true,
		upperShare: 0.85,
		upperX: -6.5,
		stairW: 4.5,
		deckLow: 23,
		deckHigh: 33,
		zoom: 1.05
	},
	v4b: {
		skirtR0: 20,
		skirtR1: 3.5,
		skirtH: 13,
		spread: 26,
		lean: -11,
		apexZ: 56,
		fairLen: 20,
		fairBottom: 6.5,
		baseR: 24,
		elevation: 0.06,
		legM: 2,
		twinLeg: true,
		upperShare: 1,
		upperX: -8,
		stairW: 5,
		deckLow: 23,
		deckHigh: 34,
		deckR: 10,
		sphereR: 5.8,
		facets: 9,
		zoom: 1.05
	},
	v4c: {
		skirtR0: 20,
		skirtR1: 3.5,
		skirtH: 13,
		spread: 26,
		lean: -11,
		apexZ: 56,
		fairLen: 20,
		fairBottom: 6.5,
		baseR: 24,
		elevation: 0.1,
		bearing: -0.3,
		legM: 2,
		twinLeg: true,
		upperShare: 1,
		upperX: -8,
		stairW: 5,
		deckLow: 23,
		deckHigh: 34,
		deckR: 10,
		sphereR: 5.8,
		facets: 9,
		zoom: 1.05
	},
	// Wild: twin leg off, giant sphere and fat fairing, lower decks.
	v3d: {
		skirtR0: 19,
		skirtR1: 4,
		skirtH: 11,
		spread: 24,
		lean: -10,
		apexZ: 50,
		fairLen: 16,
		fairTop: 3.2,
		fairBottom: 7.5,
		baseR: 23,
		deckR: 11,
		deckLow: 19,
		deckHigh: 28,
		sphereR: 7,
		facets: 8,
		legM: 2.4,
		upperShare: 0.9,
		upperX: -7,
		stairW: 5,
		elevation: 0.05,
		zoom: 1.2
	}
};
