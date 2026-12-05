import type { Vec3 } from '$lib/core/geometry';
import { Builder, add, look, scale, sub, type LabScene, type Look } from './kit';

/** Th-07: a grounded cluster of pale concrete shafts crowned by faceted cream spheres; bright
 * coloured spheres and pill pods perch at staggered heights, ribbed glass skytubes and white
 * catwalks join the spheres, and a tall hollow chimney shaft closes the group on the left. */
export type Th07 = Readonly<{
	/** Shaft radius and chimney radius/height in m. */
	shaftR: number;
	chimneyR: number;
	chimneyH: number;
	/** Heights of the three crowned shafts (back, right, front) in m. */
	hBack: number;
	hRight: number;
	hFront: number;
	/** Crown sphere radius in m and its scale for the back/right/front shafts. */
	ballR: number;
	/** Facet count of the spheres (low = more faceted). */
	facets: number;
	/** Porthole radius as share of the sphere radius. */
	hole: number;
	/** Skytube radius in m and how many tubes (1..3). */
	tubeR: number;
	tubes: number;
	/** Colour pods: 0 none, 1 spheres only, 2 spheres and pills, 3 all (wall pods). */
	pods: number;
	/** Spread of the cluster as a scale on all plan positions. */
	spread: number;
	catwalks: boolean;
	/** Rib spacing of the glass tubes in m. */
	ribM: number;
	spiral: boolean;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th07 = {
	shaftR: 2.6,
	chimneyR: 3.4,
	chimneyH: 46,
	hBack: 30,
	hRight: 21,
	hFront: 12,
	ballR: 6,
	facets: 14,
	hole: 0.18,
	tubeR: 1.5,
	tubes: 2,
	pods: 3,
	spread: 1,
	catwalks: true,
	ribM: 2.6,
	spiral: true,
	bearing: -0.55,
	elevation: 0.62,
	zoom: 1
};

const C = {
	shaft: look('shaft', { edge: false }),
	ball: look('ball'),
	red: look('crimson'),
	yellow: look('lemon'),
	orange: look('orange'),
	cyan: look('cyan'),
	coral: look('red'),
	green: look('lime'),
	white: look('white'),
	rim: look('white', { edge: false }),
	hole: look('porthole', { finish: 'gloss', edge: false }),
	dark: look('dark', { edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	rib: look('white', { edge: false }),
	rail: look('steel', { edge: false })
};

/** Unit direction in plan at angle a (radians) lifted by tilt. */
const dir = (a: number, tilt = 0): Vec3 => [
	Math.cos(a) * Math.cos(tilt),
	Math.sin(a) * Math.cos(tilt),
	Math.sin(tilt)
];

function ball(
	b: Builder,
	p: Th07,
	c: Vec3,
	r: number,
	colour: Look,
	facing: number[],
	skylight = true
) {
	b.sphere(c, r, colour, p.facets);
	for (const a of facing) {
		const n = dir(a, -0.1);
		b.porthole(add(c, scale(n, r * 0.96)), n, r * p.hole, C.rim, C.hole);
	}
	if (skylight) {
		b.column(c[0], c[1], r * 0.32, c[2] + r * 0.9, c[2] + r * 1.0, C.rim, 20);
		b.sphere([c[0], c[1], c[2] + r * 0.95], r * 0.26, C.glass, 14);
	}
}

/** Concrete shaft with horizontal joint rings. */
function shaft(b: Builder, x: number, y: number, r: number, z0: number, z1: number) {
	b.column(x, y, r, z0, z1, C.shaft, 28);
	for (let z = z0 + 6; z < z1 - 1; z += 6) b.ring([x, y, z], [0, 0, 1], r + 0.02, 0.06, C.rail, 28);
}

/** Vertical rounded pod with two stacked portholes, clipped to a wall. */
function wallPod(b: Builder, c: Vec3, w: number, h: number, colour: Look, face: Vec3) {
	b.roundBox(c[0], c[1], w, w * 0.8, w * 0.22, c[2], c[2] + h, colour);
	for (const dz of [h * 0.28, h * 0.72]) {
		const at = add([c[0], c[1], c[2] + dz], scale(face, w * 0.4));
		b.disc(at, face, w * 0.3, 0.3, C.dark, 16);
	}
}

/** Horizontal pill pod with portholes, on thin legs down to ground. */
function pillPod(b: Builder, c: Vec3, len: number, r: number, colour: Look, legs: boolean) {
	const a = add(c, [-len / 2, 0, 0]);
	const e = add(c, [len / 2, 0, 0]);
	b.pill(a, e, r, colour, 16);
	for (const dx of [-len * 0.3, len * 0.15, len * 0.45]) {
		const n: Vec3 = [0, -1, 0];
		b.porthole(add(c, [dx, -r * 0.98, 0.2]), n, r * 0.24, C.rim, C.hole);
	}
	if (legs)
		for (const [dx, dy] of [
			[-len * 0.4, -r * 0.6],
			[len * 0.4, -r * 0.6],
			[-len * 0.4, r * 0.6],
			[len * 0.4, r * 0.6]
		])
			b.rod([c[0] + dx, c[1] + dy, 0], [c[0] + dx, c[1] + dy, c[2] - r * 0.5], 0.28, C.white, 8);
}

function catwalk(b: Builder, a: Vec3, e: Vec3) {
	const d = sub(e, a);
	const side: Vec3 = scale([-d[1], d[0], 0], 0.9 / Math.hypot(d[0], d[1]));
	b.beam(a, e, 0.5, C.white);
	b.rod(add(add(a, side), [0, 0, 1]), add(add(e, side), [0, 0, 1]), 0.05, C.rail, 5);
	b.rod(add(sub(a, side), [0, 0, 1]), add(sub(e, side), [0, 0, 1]), 0.05, C.rail, 5);
}

export function th07(p: Partial<Th07> = {}, id = 'th-07'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const s = q.spread;
	const P = (x: number, y: number, z: number): Vec3 => [x * s, y * s, z];
	const R = q.ballR;

	// Hollow chimney on the left.
	const ch = P(-15, 4, 0);
	shaft(b, ch[0], ch[1], q.chimneyR, 0.3, q.chimneyH);
	b.column(ch[0], ch[1], q.chimneyR * 0.72, q.chimneyH - 0.6, q.chimneyH + 0.05, C.dark, 24);
	b.rod([ch[0] - 1, ch[1], q.chimneyH], [ch[0] - 1, ch[1], q.chimneyH + 4], 0.08, C.rail, 5);

	// Three crowned shafts: back, right, front.
	const back = P(-1, 9, 0);
	const right = P(10, 1, 0);
	const front = P(-5, -6, 0);
	shaft(b, back[0], back[1], q.shaftR, 0.3, q.hBack);
	shaft(b, right[0], right[1], q.shaftR, 0.3, q.hRight);
	shaft(b, front[0], front[1], q.shaftR, 0.3, q.hFront);
	const cBack = add(back, [0, 0, q.hBack + R * 0.85]);
	const cRight = add(right, [0, 0, q.hRight + R * 0.8]);
	const cFront = add(front, [0, 0, q.hFront + R * 0.75]);
	ball(b, q, cBack, R * 1.08, C.ball, [-1.6, -0.9], false);
	ball(b, q, cRight, R, C.ball, [-1.9, -1.2]);
	ball(b, q, cFront, R * 0.92, C.ball, [-2.4, -1.7]);
	for (const [x, y] of [
		[-1.5, 0.5],
		[1.5, -0.5],
		[0, 1.8]
	])
		b.rod(add(cBack, [x, y, R * 0.9]), add(cBack, [x, y, R * 1.9]), 0.07, C.rail, 5);
	b.sphere(add(cBack, [1.5, -0.5, R * 1.25]), 0.6, C.white, 8);

	if (q.pods >= 1) {
		// Crimson sphere high left between chimney and back shaft.
		ball(b, q, P(-8, 6, q.hBack - 3), R * 0.78, C.red, [-1.3], false);
		b.rod(P(-8, 6, q.hBack - 3 + R * 0.75), P(-8, 6, q.hBack - 3 + R * 1.5), 0.06, C.rail, 5);
		// Orange dome pod tucked low in the middle.
		ball(b, q, P(-7, 1, 15), R * 0.65, C.orange, [], true);
		// Lemon sphere low front on stubby legs.
		const y = P(-1, -15, 5.4);
		ball(b, q, y, R * 0.88, C.yellow, [-1.2, -0.4]);
		for (const a of [0.5, 2.6, 4.6])
			b.rod(
				add(y, [Math.cos(a) * 2, Math.sin(a) * 2, -5.4]),
				add(y, [Math.cos(a) * 2, Math.sin(a) * 2, -3]),
				0.3,
				C.white,
				8
			);
		// Cream cube-pod behind the front shaft.
		b.roundBox(5 * s, -3 * s, 8, 7, 2.5, 0.3, 8.5, C.ball);
		b.sphere([5 * s, -3 * s, 8.4], 3.3, C.ball, q.facets);
		b.disc([5 * s, -3 * s - 3.6, 4], [0, 1, 0], 1, 0.4, C.dark, 14);
		// Green slot pod on the back shaft.
		b.roundBox(back[0] + 2, back[1] - 2.2, 2.6, 2, 0.9, q.hBack - 13, q.hBack - 5, C.green);
		b.disc([back[0] + 2, back[1] - 3.3, q.hBack - 9], [0, 1, 0], 0.7, 0.3, C.dark, 12);
	}
	if (q.pods >= 2) {
		// Cyan pill over coral pill on slender white legs, right front.
		pillPod(b, P(16, -6, 5.5), 8, 2.6, C.coral, true);
		pillPod(b, P(16, -6.5, 10.6), 8.4, 2.6, C.cyan, false);
	}
	if (q.pods >= 3) {
		// Orange and yellow double-porthole pods clipped to the chimney.
		wallPod(b, add(ch, [-3.2 * s, -3.2, 20]), 4.2, 8, C.orange, [-0.6, -0.8, 0]);
		b.rod(add(ch, [-3.2 * s, -3.2, 0]), add(ch, [-3.2 * s, -3.2, 20]), 0.25, C.white, 8);
		wallPod(b, add(front, [-3.4, -2.8, 2.5]), 4, 7.5, C.yellow, [-0.6, -0.8, 0]);
	}

	// Ribbed glass skytubes joining the spheres.
	const tubes: Vec3[][] = [
		[add(cFront, [R * 0.6, 0.5, 0.5]), add(cRight, [-R * 0.6, -0.5, -1])],
		[add(cFront, [R * 0.5, -1, -2.5]), P(7, -6, 7), P(10, -11, 5)],
		[add(cBack, [-R * 0.4, -R * 0.5, -2]), add(cFront, [0, R * 0.5, 1.5])]
	];
	for (const path of tubes.slice(0, q.tubes)) b.ribbed(path, q.tubeR, C.glass, C.rib, q.ribM);

	if (q.catwalks) {
		catwalk(b, add(cBack, [R * 0.6, -R * 0.5, -R * 0.4]), add(cRight, [-R * 0.3, R * 0.6, 0]));
		catwalk(b, add(cBack, [-R * 0.9, 0, -R * 0.6]), add(ch, [q.chimneyR, 0, q.hBack - 2]));
		catwalk(b, P(5, -8, 8), P(12, -6, 8));
		// Balcony boxes on spheres.
		b.box(
			cRight[0] + R * 0.8,
			cRight[0] + R * 1.3,
			cRight[1] - 1.5,
			cRight[1] + 1.5,
			cRight[2] - 1.6,
			cRight[2] - 1.2,
			C.white
		);
		b.box(
			cFront[0] + R * 0.5,
			cFront[0] + R * 1.1,
			cFront[1] - R * 0.9,
			cFront[1] - R * 0.4,
			cFront[2] - 2.6,
			cFront[2] - 2.2,
			C.white
		);
	}
	if (q.spiral) b.spiral(P(9, -12, 0.3), 2.2, 6.5, 1.25, C.white, 16);

	return {
		id,
		title: 'Sphere-crowned shaft cluster',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th07Variants: Record<string, Partial<Th07>> = {
	v1a: { pods: 0, tubes: 0, catwalks: false, spiral: false },
	v1b: {},
	v1c: { ballR: 7, hBack: 32, hRight: 22, facets: 10 },
	v1d: { spread: 0.8, hole: 0.28, tubeR: 1.8 },
	v1e: { bearing: -0.25, elevation: 0.55, tubes: 3 },
	v1f: { bearing: -0.9, elevation: 0.7, chimneyH: 50 },
	// Round 2: parents v1d (compact) and v1e (three tubes, frontal view).
	v2a: { spread: 0.8, tubeR: 1.7, ballR: 6.6, bearing: -0.4, elevation: 0.6, zoom: 1.25 },
	v2b: {
		spread: 0.85,
		tubes: 3,
		ballR: 6.8,
		hBack: 32,
		bearing: -0.3,
		elevation: 0.58,
		zoom: 1.25
	},
	v2c: { spread: 0.75, tubes: 3, ballR: 7.2, facets: 10, chimneyR: 4, bearing: -0.45, zoom: 1.25 },
	// Wild: inverted height order, right sphere highest.
	v2d: { hBack: 20, hRight: 32, hFront: 8, ballR: 7.5, spread: 0.9, tubes: 3, zoom: 1.2 },
	// Round 3: parents v2b and v2a; edge-free shafts, brighter cream.
	v3a: {
		spread: 0.85,
		tubes: 3,
		ballR: 6.8,
		hBack: 32,
		bearing: -0.3,
		elevation: 0.58,
		zoom: 1.1,
		tubeR: 1.9
	},
	v3b: {
		spread: 0.8,
		tubeR: 1.7,
		ballR: 6.6,
		bearing: -0.4,
		elevation: 0.6,
		zoom: 1.1,
		tubes: 3,
		hole: 0.2
	},
	v3c: {
		spread: 0.9,
		tubes: 3,
		ballR: 7.2,
		hBack: 32,
		hFront: 10,
		facets: 12,
		bearing: -0.35,
		elevation: 0.62,
		zoom: 1.1,
		tubeR: 1.8
	},
	// Wild: fat tall chimney dominates, near-frontal view.
	v3d: { chimneyR: 4.4, chimneyH: 52, spread: 0.95, ballR: 7, tubes: 3, bearing: -0.2, zoom: 1.05 },
	// Round 4: open the cluster again so the tubes read between the spheres.
	v4a: {
		spread: 1.05,
		ballR: 6.6,
		tubes: 3,
		hBack: 32,
		hRight: 22,
		bearing: -0.3,
		elevation: 0.6,
		tubeR: 1.8,
		zoom: 1.1
	},
	v4b: {
		spread: 1.15,
		ballR: 7,
		chimneyR: 4,
		tubes: 3,
		hBack: 32,
		hRight: 22,
		bearing: -0.3,
		elevation: 0.6,
		tubeR: 1.8,
		zoom: 1.1
	}
};
