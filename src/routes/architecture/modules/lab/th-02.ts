import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from './kit';

/** Th-02: a compact postmodern stack of colliding forms. An oak gable house and a pink gable
 * house collide on top of a cobalt block that carries a coral disc and a cream chamfered
 * corner; a bright blue open half-cylinder stands in front; a curved cobalt-to-peach wrap wall
 * frames a terrazzo stair on the left and a charcoal stair climbs on the right. */
export type Th02 = Readonly<{
	/** Cobalt block plan (x0..x1, y0..y1) and height in m; navy share of the lower half. */
	blockW: number;
	blockD: number;
	blockH: number;
	/** Oak gable: width, length, eave and ridge rise in m; shift in x and y. */
	oakW: number;
	oakL: number;
	oakEave: number;
	oakRise: number;
	oakX: number;
	oakY: number;
	/** Pink gable: same, sitting further back and right, collided into the oak house. */
	pinkW: number;
	pinkL: number;
	pinkBase: number;
	pinkEave: number;
	pinkRise: number;
	pinkX: number;
	pinkY: number;
	/** Turns the pink house so its ridge runs along x. */
	pinkTurn: boolean;
	/** Half-cylinder radius, height and how far it pushes forward in m. */
	shellR: number;
	shellH: number;
	shellX: number;
	shellY: number;
	/** Front face y of the coral louver box in m. */
	louverY: number;
	/** Disc radius in m. */
	discR: number;
	/** Wrap wall height, radius of its back curve and number of colour bands. */
	wrapH: number;
	wrapR: number;
	bands: number;
	/** Terrazzo landing height and stair steps; charcoal stair steps. */
	landing: number;
	steps: number;
	darkSteps: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th02 = {
	blockW: 6,
	blockD: 6,
	blockH: 8,
	oakW: 4.6,
	oakL: 5,
	oakEave: 2.4,
	oakRise: 2.2,
	oakX: 0.4,
	oakY: 1.4,
	pinkW: 4.4,
	pinkL: 5.5,
	pinkBase: 6.5,
	pinkEave: 3.4,
	pinkRise: 2.2,
	pinkX: 5.6,
	pinkY: 3.4,
	pinkTurn: false,
	shellR: 1.9,
	shellH: 9,
	shellX: 7.4,
	shellY: 0.6,
	louverY: 4,
	discR: 1.3,
	wrapH: 7,
	wrapR: 2.2,
	bands: 6,
	landing: 3.6,
	steps: 7,
	darkSteps: 6,
	bearing: -0.62,
	elevation: 0.5,
	zoom: 1
};

const C = {
	oak: look('oak', { grain: { amount: 0.1, cellM: 0.07 } }),
	pink: look('blush'),
	ivory: look('ivory'),
	cobalt: look('royal'),
	navy: look('ink-navy'),
	coral: look('coral'),
	azure: look('azure'),
	charcoal: look('charcoal', { grain: { amount: 0.08, cellM: 0.2 } }),
	terrazzo: look('terrazzo', { grain: { amount: 0.3, cellM: 0.09 } }),
	concrete: look('stone'),
	terracotta: look('terracotta'),
	louverHole: look('band', { edge: false }),
	stair: look('charcoal', { edge: false })
};

const wrapColours = Array.from({ length: 10 }, (_, i) => `wrap-${i + 1}`);

/** Gable house with ridge along y: pentagon profile in (x, z) extruded along y. */
function gable(
	b: Builder,
	x: number,
	y: number,
	z: number,
	w: number,
	l: number,
	eave: number,
	rise: number,
	l0: Look
) {
	const profile: Vec2[] = [
		[0, 0],
		[w, 0],
		[w, eave],
		[w / 2, eave + rise],
		[0, eave]
	];
	return b.extrude(profile, [x, y, z], [1, 0, 0], [0, 0, 1], [0, 1, 0], l, l0);
}

/** Thin shell along an arc in plan (centre, radius, angles), stacked in colour bands; one smooth mesh per band. */
function shell(
	b: Builder,
	c: Vec2,
	r: number,
	a0: number,
	a1: number,
	h: number,
	t: number,
	bands: Look[],
	n = 24
) {
	const dz = h / bands.length;
	bands.forEach((l, k) => {
		const positions: number[] = [];
		const indices: number[] = [];
		const ring = (rr: number, z: number) => {
			for (let i = 0; i <= n; i++) {
				const a = a0 + ((a1 - a0) * i) / n;
				positions.push(c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, z);
			}
		};
		const [z0, z1] = [k * dz, (k + 1) * dz];
		ring(r + t, z0);
		ring(r + t, z1);
		ring(r, z0);
		ring(r, z1);
		const m = n + 1;
		const strip = (p: number, q: number, flip: boolean) => {
			for (let i = 0; i < n; i++) {
				const [a, bb, cc, d] = [p + i, p + i + 1, q + i + 1, q + i];
				indices.push(...(flip ? [a, cc, bb, a, d, cc] : [a, bb, cc, a, cc, d]));
			}
		};
		strip(0, m, false); // outer
		strip(2 * m, 3 * m, true); // inner
		strip(m, 3 * m, false); // top
		strip(0, 2 * m, true); // bottom
		for (const [e, f] of [
			[0, n],
			[n, 0]
		]) {
			void f;
			indices.push(
				e,
				2 * m + e,
				3 * m + e,
				e,
				3 * m + e,
				m + e,
				e,
				m + e,
				3 * m + e,
				e,
				3 * m + e,
				2 * m + e
			);
		}
		b.add(
			{ kind: 'mesh', positions, indices },
			{ ...l, edge: k === 0 || k === bands.length - 1 ? l.edge : false },
			1.0
		);
	});
}

function block(b: Builder, q: Th02) {
	const { blockW: W, blockD: D, blockH: H } = q;
	const half = H / 2;
	b.box(0, W, 0, D, half, H, C.cobalt);
	b.box(0, W, 0, D, 0, half, C.navy);
	// Cobalt lower front band to the left of the navy half: a lighter tile.
	b.box(-0.02, 2.2, 0.6, D * 0.55, half - 2.2, half, C.cobalt);
	// Coral disc on the left (−x) face.
	b.disc([-0.08, D * 0.45, half + 1.6], [-1, 0, 0], q.discR, 0.16, C.coral, 28);
	// Cream chamfered corner at the front-right top: a block with a pyramid cap and a cut stair.
	const cx0 = W * 0.55;
	b.box(cx0, W + 0.02, -0.02, D * 0.4, half, H - 1.2, C.ivory);
	b.extrude(
		[
			[0, 0],
			[W - cx0 + 0.02, 0],
			[(W - cx0) / 2, 1.6]
		],
		[cx0, -0.02, H - 1.2],
		[1, 0, 0],
		[0, 0, 1],
		[0, 1, 0],
		D * 0.4,
		C.ivory
	);
	const sx = cx0 + 0.15;
	for (let i = 0; i < 4; i++)
		b.box(sx + i * 0.35, sx + 1.4, -0.06, 0.02, half + 0.6, half + 0.6 + (i + 1) * 0.35, C.stair);
}

function houses(b: Builder, q: Th02) {
	const H = q.blockH;
	// Cream wedge between the houses, then the pink house behind and the oak house in front.
	b.box(
		q.pinkX - 0.6,
		q.pinkX + q.pinkW - 0.4,
		q.pinkY - 1.2,
		q.pinkY + q.pinkL,
		H - 3.6,
		q.pinkBase + 0.01,
		C.ivory
	);
	if (q.pinkTurn)
		b.extrude(
			[
				[0, 0],
				[q.pinkL, 0],
				[q.pinkL, q.pinkEave],
				[q.pinkL / 2, q.pinkEave + q.pinkRise],
				[0, q.pinkEave]
			],
			[q.pinkX + q.pinkW, q.pinkY, q.pinkBase],
			[0, 1, 0],
			[0, 0, 1],
			[-1, 0, 0],
			q.pinkW,
			C.pink
		);
	else gable(b, q.pinkX, q.pinkY, q.pinkBase, q.pinkW, q.pinkL, q.pinkEave, q.pinkRise, C.pink);
	gable(b, q.oakX, q.oakY, H, q.oakW, q.oakL, q.oakEave, q.oakRise, C.oak);
}

function front(b: Builder, q: Th02) {
	// Bright blue half-cylinder shell, open towards the back.
	shell(
		b,
		[q.shellX, q.shellY + q.shellR],
		q.shellR,
		Math.PI,
		Math.PI * 2,
		q.shellH,
		0.22,
		[C.azure],
		16
	);
	// Pink rounded plinth in front of the block.
	b.roundBox(q.shellX - q.shellR - 1.1, -0.8, 1.6, 1.4, 0.5, 0, 2.6, C.pink);
	// Right side: coral perforated louver box over a terracotta block, then the charcoal stair.
	const rx = q.shellX + q.shellR + 0.2;
	const ly = q.louverY;
	b.box(rx, rx + 1.6, ly - 0.4, ly + 2.2, 0, 4.2, C.terracotta);
	b.box(rx + 0.2, rx + 1.6, ly, ly + 1.8, 4.2, 6.6, C.coral);
	const holes: [Vec3, Vec3, Vec3, Vec3, Vec3][] = [];
	for (let i = 0; i < 5; i++)
		for (let j = 0; j < 8; j++) {
			const x = rx + 0.4 + i * 0.25;
			const z = 4.45 + j * 0.27;
			const y = ly - 0.02;
			holes.push([
				[x, y, z],
				[x + 0.11, y, z],
				[x + 0.11, y, z + 0.11],
				[x, y, z + 0.11],
				[0, -1, 0]
			]);
		}
	b.quads(holes, C.louverHole);
	const run = q.darkSteps * 0.6;
	b.steps(
		[rx + 2.2, 3.2 - run, 0],
		[0, 1],
		run,
		q.darkSteps * 0.6,
		2.4,
		q.darkSteps,
		C.charcoal,
		0.6,
		true
	);
}

function left(b: Builder, q: Th02) {
	// Terrazzo landing on a concrete base, then the stair down to the front.
	const x0 = -2.6;
	const x1 = -0.02;
	b.box(x0, x1, 3.4, q.blockD - 0.4, 0, q.landing - 0.4, C.concrete);
	b.box(x0, x1, 3.4, q.blockD - 0.4, q.landing - 0.4, q.landing, C.terrazzo);
	const run = 3.4;
	b.steps([x1, 3.4 - run, 0], [0, 1], run, q.landing, x1 - x0, q.steps, C.terrazzo, 0.4, true);
	// Curved wrap wall: straight along y at the far left, bending around the back.
	const bands = wrapColours.slice(0, q.bands).map((c) => look(c));
	bands.reverse();
	const wx = x0 - 0.3;
	const wy = q.blockD - 0.4;
	const step = q.wrapH / bands.length;
	for (let k = 0; k < bands.length; k++)
		b.box(wx - 0.25, wx, 0.2, wy, k * step, (k + 1) * step, { ...bands[k], edge: false });
	shell(b, [wx + q.wrapR, wy], q.wrapR, Math.PI / 2, Math.PI, q.wrapH, 0.25, bands, 10);
	// Small yellow tile at the stair foot.
	b.box(x1 - 0.5, x1 + 0.1, -0.3, 0.1, 0, 0.3, look('canary'));
}

export function th02(p: Partial<Th02> = {}, id = 'th-02'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	block(b, q);
	houses(b, q);
	front(b, q);
	left(b, q);
	return {
		id,
		title: 'Postmodern stack of colliding gables, shell and stairs',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th02Variants: Record<string, Partial<Th02>> = {
	v1a: { bearing: -0.5 },
	v1b: {},
	v1c: { pinkBase: 7.2, pinkX: 5, pinkY: 3, oakRise: 2.6 },
	v1d: { shellH: 10, shellR: 2.2, shellX: 7.8, bearing: -0.75 },
	v1e: { wrapH: 8, wrapR: 2.8, bands: 5, landing: 4.2 },
	// Wild: low block, houses collide deeply, steep view.
	v1f: { blockH: 6.5, pinkBase: 5, pinkX: 4.4, oakW: 5.2, elevation: 0.62 },
	// Round 2: parents v1c (higher pink) and v1b; bigger oak flush to the front, smooth shell.
	v2a: {
		pinkBase: 7.2,
		pinkX: 5,
		pinkY: 3,
		oakRise: 2.6,
		oakW: 5.4,
		oakL: 5.4,
		oakY: 0.2,
		bearing: -0.7
	},
	v2b: { blockW: 7, shellR: 2.1, shellX: 8.2, pinkX: 6.4, oakW: 5.4, oakY: 0.4, elevation: 0.45 },
	v2c: {
		pinkBase: 7.2,
		pinkX: 5,
		pinkY: 3,
		oakRise: 2.6,
		oakW: 5.4,
		oakL: 5.4,
		oakY: 0.2,
		bearing: -0.85,
		elevation: 0.45
	},
	// Wild: the pink house turned across the oak ridge.
	v2d: {
		pinkTurn: true,
		pinkBase: 7,
		pinkX: 4.6,
		pinkY: 3.8,
		pinkW: 4,
		pinkL: 6,
		oakW: 5.4,
		oakY: 0.2,
		bearing: -0.7
	},
	// Round 3: parents v2b and v2a; smooth ten-band wrap, coral louver box pulled forward.
	v3a: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkX: 6.4,
		oakW: 5.4,
		oakY: 0.4,
		elevation: 0.45,
		bands: 10,
		louverY: 2.6
	},
	v3b: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkBase: 7.2,
		pinkX: 6,
		pinkY: 3,
		oakRise: 2.6,
		oakW: 5.4,
		oakL: 5.4,
		oakY: 0.2,
		bearing: -0.75,
		bands: 10,
		louverY: 2.6
	},
	v3c: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkX: 6.4,
		oakW: 5.4,
		oakY: 0.4,
		elevation: 0.5,
		bands: 10,
		louverY: 2.6,
		wrapH: 7.6,
		landing: 4
	},
	// Wild: pink house turned across, on the wider block.
	v3d: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkTurn: true,
		pinkBase: 7,
		pinkX: 5.4,
		pinkY: 3.8,
		pinkW: 4,
		pinkL: 6,
		oakW: 5.4,
		oakY: 0.4,
		elevation: 0.45,
		bands: 10,
		louverY: 2.6
	},
	// Round 4: parents v3c and v3a; broader view onto the disc face, taller oak roof.
	v4a: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkX: 6.4,
		oakW: 5.4,
		oakY: 0.4,
		elevation: 0.5,
		bands: 10,
		louverY: 2.6,
		wrapH: 7.6,
		landing: 4,
		bearing: -0.75
	},
	v4b: {
		blockW: 7,
		shellR: 2.1,
		shellX: 8.2,
		pinkX: 6.4,
		pinkBase: 7,
		oakW: 5.4,
		oakY: 0.4,
		oakRise: 2.6,
		elevation: 0.45,
		bands: 10,
		louverY: 2.6,
		wrapH: 7.6,
		landing: 4
	}
};
