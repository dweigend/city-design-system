import { Builder, look, type LabScene } from './kit';

/** Th-14: a colonnaded plinth, a colour-blocked band wrapped by a V-shaped zigzag stair, and a
 * three-part superstructure (glass tower, capsule cluster, louvered box) under a vaulted crown. */
export type Th14 = Readonly<{
	/** Band footprint side in m. */
	side: number;
	/** Plinth overhang beyond the band in m. */
	overhang: number;
	/** Colonnade height and clerestory band height in m. */
	colonnadeM: number;
	clerestoryM: number;
	/** Colour band height in m. */
	bandM: number;
	/** Upper superstructure height in m. */
	upperM: number;
	/** Inset of the upper parts from the band edge in m. */
	upperInset: number;
	/** 'triple' = glass + capsules + louvers; 'tower' = one glass box; 'stack' = two glass steps;
	 * 'pod' = capsules wrap a glass core on two faces. */
	upper: 'triple' | 'tower' | 'stack' | 'pod';
	/** V stair: 'v' spans both faces with a corner landing; 'zig' = straight flights on one face. */
	stair: 'v' | 'zig' | 'none';
	/** Lowest point of the V above the band base, as a share of the band height. */
	stairDip: number;
	/** Capsule grid columns x rows. */
	capsules: readonly [number, number];
	/** Capsule cube side in m. */
	capsuleM: number;
	stairSteps: number;
	/** Depth of the solid stair band below each tread in m. */
	stairThick: number;
	/** Share of the band side the glass tower takes on the left. */
	glassShare: number;
	zoom: number;
	elevation: number;
	colour: 'blocks' | 'plain';
	crown: boolean;
	bearing: number;
}>;

const base: Th14 = {
	side: 16,
	overhang: 2,
	colonnadeM: 4,
	clerestoryM: 2.6,
	bandM: 12,
	upperM: 14,
	upperInset: 0,
	upper: 'triple',
	stair: 'v',
	stairDip: 0.25,
	capsules: [4, 4],
	capsuleM: 2.6,
	stairSteps: 30,
	stairThick: 1.5,
	glassShare: 0.62,
	zoom: 0.98,
	elevation: 0.5,
	colour: 'blocks',
	crown: true,
	bearing: -1.0
};

const C = {
	white: look('white'),
	stone: look('stone', { grain: { amount: 0.03, cellM: 0.2 } }),
	dark: look('charcoal'),
	pink: look('pink'),
	cobalt: look('cobalt'),
	coral: look('coral', { edge: false }),
	cream: look('cream'),
	hole: look('dark', { edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	mullion: look('steel', { edge: false }),
	metal: look('metal', { grain: { amount: 0.05, cellM: 0.12 } }),
	fin: look('steel', { edge: false }),
	solar: look('solar'),
	paper: look('paper')
};

function plinth(b: Builder, p: Th14) {
	const o = p.overhang;
	const s = p.side;
	const [x0, x1, y0, y1] = [-o, s + o, -o, s + o];
	const ch = 1.6;
	const oct = (inset: number): [number, number][] => [
		[x0 + ch + inset, y0 + inset],
		[x1 - ch - inset, y0 + inset],
		[x1 - inset, y0 + ch + inset],
		[x1 - inset, y1 - ch - inset],
		[x1 - ch - inset, y1 - inset],
		[x0 + ch + inset, y1 - inset],
		[x0 + inset, y1 - ch - inset],
		[x0 + inset, y0 + ch + inset]
	];
	const h0 = p.colonnadeM;
	const h1 = h0 + p.clerestoryM;
	// Recessed ground floor behind a ring of columns.
	b.prism(oct(1.2), 0, h0, C.paper);
	b.prism(oct(0), h0 - 0.1, h0 + 0.7, C.white);
	b.prism(oct(0.05), h0 + 0.7, h0 + 1.6, C.dark);
	b.prism(oct(0), h0 + 1.6, h1, C.white);
	b.prism(oct(-0.15), h1, h1 + 0.25, C.stone);
	const n = Math.round((s + 2 * o) / 3.2);
	for (let i = 0; i <= n; i++) {
		const t = x0 + ch + ((x1 - x0 - 2 * ch) * i) / n;
		b.box(t - 0.2, t + 0.2, y0 + 0.2, y0 + 0.6, 0, h0, C.stone);
		const u = y0 + ch + ((y1 - y0 - 2 * ch) * i) / n;
		b.box(x0 + 0.2, x0 + 0.6, u - 0.2, u + 0.2, 0, h0, C.stone);
	}
	return h1 + 0.25;
}

function band(b: Builder, p: Th14, z0: number) {
	const s = p.side;
	const z1 = z0 + p.bandM;
	const H = p.bandM;
	b.box(0, s, 0, s, z0, z1, p.colour === 'blocks' ? C.pink : C.white);
	if (p.colour !== 'blocks') return z1;
	const e = 0.06;
	// Left face (-x): cobalt lower-left block, cobalt top strip, white corner square.
	b.box(-e, 0, s * 0.45, s, z0, z0 + H * 0.33, C.cobalt);
	b.box(-e, 0, 0, s * 0.25, z1 - H * 0.42, z1, C.white);
	// Right face (-y): cobalt field with a white billboard and coral disc.
	b.box(0, s, -e, 0, z0 + H * 0.25, z1, C.cobalt);
	b.box(0, s * 0.3, -e * 1.5, 0, z0, z0 + H * 0.25, C.pink);
	b.box(s * 0.62, s * 0.98, -e * 2, 0, z0 + H * 0.15, z1 - H * 0.12, C.white);
	b.disc([s * 0.8, -e * 2.2, z0 + H * 0.5], [0, 1, 0], s * 0.13, 0.08, C.coral, 32);
	b.box(s * 0.62, s * 0.98, -e * 2.4, -e * 2, z0 + H * 0.15, z0 + H * 0.35, C.cobalt);
	// Billboard lettering: two dark text strips at the top of the white panel.
	b.box(s * 0.65, s * 0.95, -e * 2.6, -e * 2, z1 - H * 0.2, z1 - H * 0.16, C.dark);
	b.box(s * 0.65, s * 0.8, -e * 2.6, -e * 2, z1 - H * 0.24, z1 - H * 0.225, C.dark);
	return z1;
}

function vStair(b: Builder, p: Th14, z0: number) {
	const s = p.side;
	const top = z0 + p.bandM;
	const low = z0 + p.bandM * p.stairDip;
	const w = 1.8;
	const n = p.stairSteps;
	const t = p.stairThick;
	// Flight 1 on the left face: from the far end (y=s) down to the corner.
	const run = s - 1;
	for (let i = 0; i < n; i++) {
		const y0 = s - (run * i) / n;
		const y1 = s - (run * (i + 1)) / n;
		const z = top - ((top - low) * (i + 1)) / n;
		b.box(-w, 0, y1, y0, z - t, z, C.dark);
	}
	// Corner landing.
	b.box(-w, 1, -w, 1, low - t, low, C.dark);
	if (p.stair === 'zig') return;
	// Flight 2 on the right face: from the corner up to the far end (x=s).
	for (let i = 0; i < n; i++) {
		const x0 = 1 + (run * i) / n;
		const x1 = 1 + (run * (i + 1)) / n;
		const z = low + ((top - low) * (i + 1)) / n;
		b.box(x0, x1, -w, 0, z - t, z, C.dark);
	}
	// Top landings with a thin rail line.
	b.box(-w, 0, s - 0.2, s + 0.4, top - t, top, C.dark);
	b.box(s - 0.4, s + 0.4, -w, 0, top - t, top, C.dark);
}

function glassBox(
	b: Builder,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number
) {
	b.box(x0, x1, y0, y1, z0, z1, C.glass);
	const floors = Math.round((z1 - z0) / 3.2);
	for (let k = 1; k <= floors; k++) {
		const z = z0 + ((z1 - z0) * k) / floors;
		b.box(x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, z - 0.22, z, C.white);
	}
	for (let y = y0; y <= y1 + 0.01; y += 1.6)
		b.box(x0 - 0.08, x0, y - 0.04, y + 0.04, z0, z1, C.mullion);
	for (let x = x0; x <= x1 + 0.01; x += 1.6)
		b.box(x - 0.04, x + 0.04, y0 - 0.08, y0, z0, z1, C.mullion);
}

function capsules(b: Builder, p: Th14, x: number, y0: number, z0: number) {
	const [cols, rows] = p.capsules;
	const c = p.capsuleM;
	for (let r = 0; r < rows; r++)
		for (let k = 0; k < cols; k++) {
			const jitter = ((r * 7 + k * 3) % 3) * 0.35;
			const xa = x - jitter;
			const ya = y0 + k * c;
			const za = z0 + r * c;
			b.box(xa, xa + 3.4, ya, ya + c - 0.12, za, za + c - 0.12, C.cream);
			b.disc(
				[xa - 0.02, ya + (c - 0.12) / 2, za + (c - 0.12) / 2],
				[1, 0, 0],
				c * 0.27,
				0.06,
				C.cream,
				20
			);
			b.disc(
				[xa - 0.05, ya + (c - 0.12) / 2, za + (c - 0.12) / 2],
				[1, 0, 0],
				c * 0.21,
				0.06,
				C.hole,
				20
			);
		}
}

function louvers(
	b: Builder,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number
) {
	b.box(x0 + 0.3, x1, y0 + 0.3, y1, z0, z1, C.metal);
	for (let x = x0 + 0.3; x <= x1; x += 0.45) b.box(x - 0.06, x + 0.06, y0, y0 + 0.3, z0, z1, C.fin);
	for (let y = y0 + 0.3; y <= y1; y += 0.45) b.box(x0, x0 + 0.3, y - 0.06, y + 0.06, z0, z1, C.fin);
	// Small tilted solar panel on top, at the back-left corner.
	b.extrude(
		[
			[0, 0],
			[4.2, 0],
			[4.2, 2.6],
			[0, 2.6]
		],
		[x0 + 0.4, y0 + 0.6, z1 + 0.2],
		[1, 0, 0],
		[0, 0.85, 0.5],
		[0, -0.5, 0.85],
		0.12,
		C.solar
	);
}

function upper(b: Builder, p: Th14, z0: number) {
	const s = p.side;
	const i = p.upperInset;
	const z1 = z0 + p.upperM;
	// Roof terrace slab of the band.
	if (p.upper === 'tower') {
		glassBox(b, i + 1, s - i, i + 1, s - i, z0, z1);
		return z1;
	}
	if (p.upper === 'pod') {
		glassBox(b, i + 4, s - i, i + 4, s - i, z0, z1);
		capsules(
			b,
			{ ...p, capsules: [Math.floor((s - 2) / p.capsuleM), 4] },
			i + 0.6,
			i + 0.5,
			z0 + 0.6
		);
		for (let r = 0; r < 4; r++)
			for (let k = 0; k < Math.floor((s - 4) / p.capsuleM); k++) {
				const c = p.capsuleM;
				const xa = i + 4 + k * c;
				const za = z0 + 0.6 + r * c;
				b.box(xa, xa + c - 0.12, i + 0.6, i + 4, za, za + c - 0.12, C.cream);
				b.disc(
					[xa + (c - 0.12) / 2, i + 0.57, za + (c - 0.12) / 2],
					[0, 1, 0],
					c * 0.21,
					0.06,
					C.hole,
					20
				);
			}
		return z1;
	}
	if (p.upper === 'stack') {
		glassBox(b, i, s - i, i, s - i, z0, z0 + p.upperM * 0.55);
		glassBox(b, i + 3, s - i - 1, i + 3, s - i - 1, z0 + p.upperM * 0.55, z1);
		return z1;
	}
	// Glass tower on the back-left, full height.
	glassBox(b, i + 1.5, s * p.glassShare, i + 2, s - i, z0, z1);
	// Louvered box on the right-front.
	louvers(b, s * 0.6, s - i, i, s * 0.55, z0, z1 - 2.5);
	// Capsule cluster at the front corner.
	capsules(b, p, i + 0.8, i + 1.2, z0 + 0.8);
	// Elevator shaft below capsules.
	b.box(i + 1.6, i + 3.6, s * 0.42, s * 0.52, z0, z0 + 3, C.white);
	return z1;
}

function crown(b: Builder, p: Th14, z: number) {
	const s = p.side;
	const x1 = p.upper === 'triple' ? s * (p.glassShare + 0.06) : s;
	b.box(0.6, x1, 1.2, s + 0.6, z, z + 0.5, C.white);
	b.box(0.9, x1 - 0.3, 1.5, s + 0.3, z + 0.5, z + 0.7, C.stone);
	// Barrel vault cap along y.
	const r = 2.2;
	const cx = (0.6 + x1) / 2;
	const prof = Array.from({ length: 13 }, (_, k): [number, number] => {
		const a = (k / 12) * Math.PI;
		return [Math.cos(a) * r, Math.sin(a) * r];
	});
	b.extrude(prof, [cx, s * 0.35, z + 0.7], [1, 0, 0], [0, 0, 1], [0, 1, 0], s * 0.4, C.white);
}

export function th14(p: Partial<Th14> = {}, id = 'th-14'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const zBand = plinth(b, q);
	const zUpper = band(b, q, zBand);
	if (q.stair !== 'none') vStair(b, q, zBand);
	// Terrace rail and slab.
	b.box(0, q.side, 0, q.side, zUpper, zUpper + 0.3, C.stone);
	const top = upper(b, q, zUpper + 0.3);
	if (q.crown) crown(b, q, top);
	return {
		id,
		title: 'Zigzag stair on a layered block',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th14Variants: Record<string, Partial<Th14>> = {
	v1a: {
		upper: 'tower',
		colour: 'plain',
		stair: 'none',
		crown: false,
		capsuleM: 2.1,
		stairSteps: 16,
		stairThick: 1.1,
		zoom: 1
	},
	v1b: { upper: 'tower', stair: 'v', capsuleM: 2.1, stairSteps: 16, stairThick: 1.1, zoom: 1 },
	v1c: { capsuleM: 2.1, stairSteps: 16, stairThick: 1.1, zoom: 1 },
	v1d: { overhang: 3.5, bandM: 10, upper: 'stack', zoom: 1 },
	v1e: { stair: 'zig', capsules: [3, 3], capsuleM: 2.1, zoom: 1 },
	v1f: {
		side: 18,
		upperM: 16,
		stairDip: 0.1,
		bearing: -0.85,
		capsuleM: 2.1,
		stairSteps: 16,
		stairThick: 1.1,
		zoom: 1
	},
	// Round 2: parents v1c (proportions) and v1f (bigger, deeper V).
	v2a: { zoom: 1.55 },
	v2b: {
		zoom: 1.55,
		side: 18,
		upperM: 16,
		stairDip: 0.1,
		bearing: -0.85,
		capsules: [4, 4],
		capsuleM: 2.8
	},
	v2c: {
		zoom: 1.55,
		bandM: 13,
		upperM: 15,
		stairDip: 0.15,
		capsules: [3, 4],
		capsuleM: 3,
		overhang: 3
	},
	v2d: { zoom: 1.55, upper: 'pod', stairDip: 0.15 },
	// Round 3: parents v2c (3-column capsules, glass visible) and v2a (balanced band).
	v3a: {
		zoom: 1.2,
		bandM: 13,
		upperM: 15,
		stairDip: 0.15,
		capsules: [3, 4],
		capsuleM: 3,
		overhang: 3
	},
	v3b: { zoom: 1.2, capsules: [3, 4], capsuleM: 2.8, glassShare: 0.66, stairDip: 0.2 },
	v3c: {
		zoom: 1.2,
		bandM: 13,
		upperM: 16,
		stairDip: 0.15,
		capsules: [3, 4],
		capsuleM: 3,
		overhang: 3,
		colonnadeM: 5,
		elevation: 0.45
	},
	v3d: { zoom: 1.2, upper: 'stack', stairDip: 0, overhang: 3, bandM: 14 },
	// Final: v3a framed whole, with billboard lettering and the solar panel in view.
	v4a: { bandM: 13, upperM: 15, stairDip: 0.15, capsules: [3, 4], capsuleM: 3, overhang: 3 }
};
