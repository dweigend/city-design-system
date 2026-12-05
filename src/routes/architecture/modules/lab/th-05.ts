import type { Vec3 } from '$lib/core/geometry';
import { Builder, add, dot, look, rng, scale, sub, unit, type LabScene, type Look } from './kit';

/** Th-05: a tall tower of two colliding clusters of rotated prisms, a broad lower cluster and
 * an overhanging upper one, split at mid-height by a razor-thin projecting observation deck.
 * Every facet takes one of four steps of an ochre-to-indigo ramp by its angle to the sun, and
 * carries a fine grid of square perforations; open timber and violet frames and crystalline
 * nodes show at the waist, stepped concrete terraces at the base. */
export type Th05 = Readonly<{
	/** Prisms per cluster, their size range and the spread of their centres in m. */
	count: number;
	sizeMin: number;
	sizeMax: number;
	spread: number;
	/** Prism height range as share of the cluster height. */
	tallMin: number;
	tallMax: number;
	/** Largest tilt of a prism out of plumb and the yaw range in rad. */
	tilt: number;
	yaw: number;
	/** Heights of the lower cluster, the deck and the upper cluster in m. */
	lowH: number;
	deckZ: number;
	upH: number;
	/** Upper cluster shift (overhang) in x and y in m, and its scale against the lower one. */
	shiftX: number;
	shiftY: number;
	upK: number;
	/** Deck radius and thickness in m. */
	deckR: number;
	deckT: number;
	/** Perforation pitch and hole share of the pitch. */
	pitch: number;
	hole: number;
	/** Sun direction as bearing and elevation in rad. */
	sunBearing: number;
	sunElevation: number;
	/** Ramp thresholds: dot with the sun above which a face is gold, lavender, plum. */
	gold: number;
	lavender: number;
	plum: number;
	/** Number of crystalline nodes at the waist and open frames. */
	nodes: number;
	frames: number;
	/** Upright core box per cluster as share of the cluster height (0 = none). */
	core: number;
	seed: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th05 = {
	count: 6,
	sizeMin: 7,
	sizeMax: 12,
	spread: 5,
	tallMin: 0.45,
	tallMax: 0.8,
	tilt: 0.35,
	yaw: 0.6,
	lowH: 20,
	deckZ: 21,
	upH: 20,
	shiftX: 2,
	shiftY: -1,
	upK: 0.9,
	deckR: 10,
	deckT: 0.3,
	pitch: 0.7,
	hole: 0.5,
	sunBearing: 0.9,
	sunElevation: 0.6,
	gold: 0.45,
	lavender: 0.1,
	plum: -0.3,
	nodes: 3,
	frames: 2,
	core: 0,
	seed: 5,
	bearing: -0.3,
	elevation: 0.28,
	zoom: 1
};

const ramp = ['gold', 'lavender', 'plum', 'indigo'] as const;
const face = Object.fromEntries(ramp.map((c) => [c, look(c, { edge: false })])) as Record<
	(typeof ramp)[number],
	Look
>;
const hole = Object.fromEntries(ramp.map((c) => [c, look(`${c}-hole`, { edge: false })])) as Record<
	(typeof ramp)[number],
	Look
>;
const C = {
	timber: look('timber', { edge: false }),
	violet: look('violet-frame', { edge: false }),
	crystal: look('crystal'),
	deck: look('deck'),
	concrete: look('concrete'),
	stone: look('stone'),
	osb: look('osb', { grain: { amount: 0.18, cellM: 0.3 } })
};

type Axes = [Vec3, Vec3, Vec3];

/** Local axes of a prism tilted by (rx, ry) and turned by yaw. */
function axes(yaw: number, rx: number, ry: number): Axes {
	const rot = (v: Vec3): Vec3 => {
		// Tilt about x, then about y, then yaw about z.
		let [x, y, z] = v;
		[y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
		[x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
		[x, y] = [x * Math.cos(yaw) - y * Math.sin(yaw), x * Math.sin(yaw) + y * Math.cos(yaw)];
		return [x, y, z];
	};
	return [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
}

function step(n: Vec3, sun: Vec3, q: Th05): (typeof ramp)[number] {
	const d = dot(n, sun);
	return d > q.gold ? 'gold' : d > q.lavender ? 'lavender' : d > q.plum ? 'plum' : 'indigo';
}

/** One rotated box: six faces coloured by the sun ramp, each with a perforation grid. */
function facetBox(b: Builder, c: Vec3, size: Vec3, ax: Axes, sun: Vec3, q: Th05) {
	const quads: Record<string, [Vec3, Vec3, Vec3, Vec3, Vec3][]> = {};
	const holes: Record<string, [Vec3, Vec3, Vec3, Vec3, Vec3][]> = {};
	for (let k = 0; k < 3; k++)
		for (const sgn of [-1, 1]) {
			const n = scale(ax[k], sgn);
			const [i, j] = [(k + 1) % 3, (k + 2) % 3];
			const u = scale(ax[i], size[i] / 2);
			const v = scale(ax[j], size[j] / 2);
			const m = add(c, scale(n, size[k] / 2));
			const tone = step(n, sun, q);
			(quads[tone] ??= []).push([
				sub(sub(m, u), v),
				add(sub(m, v), u),
				add(add(m, u), v),
				sub(add(m, v), u),
				n
			]);
			if (n[2] > 0.85) continue;
			// Perforation grid: square holes on the pitch, kept clear of the edges.
			const nu = Math.floor(size[i] / q.pitch) - 1;
			const nv = Math.floor(size[j] / q.pitch) - 1;
			const s = (q.pitch * q.hole) / 2;
			const lift = scale(n, 0.03);
			for (let a = 0; a < nu; a++)
				for (let e = 0; e < nv; e++) {
					const pu = (a - (nu - 1) / 2) * q.pitch;
					const pv = (e - (nv - 1) / 2) * q.pitch;
					const p = add(add(m, lift), add(scale(ax[i], pu), scale(ax[j], pv)));
					const du = scale(ax[i], s);
					const dv = scale(ax[j], s);
					(holes[tone] ??= []).push([
						sub(sub(p, du), dv),
						add(sub(p, dv), du),
						add(add(p, du), dv),
						sub(add(p, dv), du),
						n
					]);
				}
		}
	for (const [tone, list] of Object.entries(quads))
		b.quads(list, face[tone as (typeof ramp)[number]]);
	for (const [tone, list] of Object.entries(holes))
		b.quads(list, hole[tone as (typeof ramp)[number]]);
}

/** A cluster of rotated prisms between z0 and z0 + h around (cx, cy). */
function cluster(
	b: Builder,
	q: Th05,
	cx: number,
	cy: number,
	z0: number,
	h: number,
	k: number,
	r: () => number,
	sun: Vec3
) {
	if (q.core > 0) {
		const s = q.sizeMax * k * 0.9;
		facetBox(
			b,
			[cx - 1, cy + 1.5, z0 + (h * q.core) / 2],
			[s, s * 0.8, h * q.core],
			axes(0.25, 0, 0),
			sun,
			q
		);
	}
	for (let i = 0; i < q.count; i++) {
		const t = i / Math.max(1, q.count - 1);
		const w = (q.sizeMin + (q.sizeMax - q.sizeMin) * r()) * k;
		const d = (q.sizeMin + (q.sizeMax - q.sizeMin) * r()) * k;
		const tall = h * (q.tallMin + (q.tallMax - q.tallMin) * r());
		const ang = i * 2.4 + r();
		const rad = q.spread * k * (0.3 + 0.7 * r());
		const c: Vec3 = [
			cx + Math.cos(ang) * rad,
			cy + Math.sin(ang) * rad * 0.7,
			z0 + tall / 2 + (h - tall) * t * 0.8
		];
		const ax = axes((r() - 0.5) * 2 * q.yaw, (r() - 0.5) * 2 * q.tilt, (r() - 0.5) * 2 * q.tilt);
		facetBox(b, c, [w, d, tall], ax, sun, q);
	}
}

function waist(b: Builder, q: Th05, r: () => number) {
	const z = q.deckZ;
	// Razor-thin observation deck, slightly off-centre towards the front.
	b.column(q.shiftX * 0.4, -2, q.deckR, z - q.deckT, z, C.deck, 40);
	// Crystalline nodes: low-poly spheres around the deck.
	for (let i = 0; i < q.nodes; i++) {
		const a = i * 2.1 + 0.4;
		b.sphere(
			[Math.cos(a) * 3.5, Math.sin(a) * 2.5 - 1, z + (i % 2 ? -1.6 : 2.4)],
			3.4 - i * 0.4,
			C.crystal,
			5
		);
	}
	// Open frames: a timber lattice on the left and a violet one at the back of the waist.
	if (q.frames > 0) b.lattice(-9, -4, -3, 2, z - 6, z + 5, 4, 0.35, C.timber);
	if (q.frames > 1) b.lattice(-7, -2, 2, 6, 4, z - 1, 5, 0.4, C.violet);
	if (q.frames > 2) b.lattice(-8, -3, 1, 5, z + 6, z + q.upH - 2, 5, 0.4, C.violet);
	void r;
}

function base_(b: Builder, q: Th05) {
	// Stepped concrete terraces wrapping the foot of the tower.
	for (let i = 0; i < 4; i++)
		b.box(-14 + i * 1.2, 2 - i * 0.8, -15 + i * 1.4, -4, 0, 0.45 * (i + 1), C.concrete);
	b.steps([4, -16, 0], [1, 0], 6, 2, 4, 8, C.stone, 0.3, true);
	b.box(2, 14, -12, -5, 0, 2, C.stone);
	b.box(9, 14, -12, -8, 2, 4.2, C.osb);
	void q;
}

export function th05(p: Partial<Th05> = {}, id = 'th-05'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const r = rng(q.seed);
	const sun = unit([
		Math.sin(q.sunBearing) * Math.cos(q.sunElevation),
		-Math.cos(q.sunBearing) * Math.cos(q.sunElevation),
		Math.sin(q.sunElevation)
	]);
	cluster(b, q, 0, 0, 0, q.lowH, 1, r, sun);
	cluster(b, q, q.shiftX, q.shiftY, q.deckZ + 1.5, q.upH, q.upK, r, sun);
	waist(b, q, r);
	base_(b, q);
	return {
		id,
		title: 'Colliding prism clusters split by a thin deck',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th05Variants: Record<string, Partial<Th05>> = {
	v1a: { count: 4, tilt: 0.15, pitch: 1.2, nodes: 0, frames: 0 },
	v1b: {},
	v1c: { seed: 11, tilt: 0.45 },
	v1d: { seed: 23, shiftX: 4, shiftY: -3, upK: 1 },
	v1e: { count: 8, sizeMin: 6, sizeMax: 10, spread: 6, frames: 3 },
	// Wild: few huge tilted slabs, low sun.
	v1f: { count: 4, sizeMin: 10, sizeMax: 14, tilt: 0.55, sunElevation: 0.3, seed: 7 },
	// Round 2: parents v1e (packed, three frames) and v1b; upright core, low camera.
	v2a: {
		count: 8,
		sizeMin: 6,
		sizeMax: 10,
		spread: 6,
		frames: 3,
		core: 1,
		tilt: 0.3,
		elevation: 0.18
	},
	v2b: { core: 1, sizeMin: 9, sizeMax: 13, spread: 4, elevation: 0.18 },
	v2c: {
		count: 8,
		sizeMin: 6,
		sizeMax: 10,
		spread: 6,
		frames: 3,
		core: 1,
		seed: 3,
		upK: 0.85,
		shiftX: 3,
		elevation: 0.18
	},
	// Wild: many small crystalline prisms, strong tilt.
	v2d: {
		count: 12,
		sizeMin: 5,
		sizeMax: 8,
		spread: 6,
		tilt: 0.5,
		core: 0.9,
		frames: 3,
		elevation: 0.18
	},
	// Round 3: parents v2a and v2c; chunkier near-cubic prisms, stronger tilt, more gold.
	v3a: {
		count: 8,
		sizeMin: 8,
		sizeMax: 12,
		spread: 6,
		frames: 3,
		core: 1,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.05,
		elevation: 0.18
	},
	v3b: {
		count: 8,
		sizeMin: 8,
		sizeMax: 12,
		spread: 6,
		frames: 3,
		core: 1,
		seed: 3,
		upK: 0.85,
		shiftX: 3,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.05,
		elevation: 0.18
	},
	v3c: {
		count: 6,
		sizeMin: 8,
		sizeMax: 12,
		spread: 6,
		frames: 3,
		core: 1,
		seed: 9,
		deckR: 11,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.05,
		elevation: 0.18
	},
	// Wild: three huge tumbling dice per cluster.
	v3d: {
		count: 3,
		sizeMin: 12,
		sizeMax: 15,
		spread: 4,
		tilt: 0.6,
		core: 0.8,
		frames: 3,
		tallMin: 0.6,
		tallMax: 0.75,
		gold: 0.35,
		lavender: 0.05,
		elevation: 0.18
	},
	// Round 4: parents v3b and v3a; broader mass, stronger overhang, wider deck, lower eye.
	v4a: {
		count: 8,
		sizeMin: 8,
		sizeMax: 13,
		spread: 7,
		frames: 3,
		core: 1,
		seed: 3,
		upK: 0.9,
		shiftX: 4,
		deckR: 12,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.1,
		elevation: 0.18
	},
	v4b: {
		count: 7,
		sizeMin: 8,
		sizeMax: 12,
		spread: 6,
		frames: 3,
		core: 1,
		seed: 3,
		upK: 1,
		shiftX: 4,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.05,
		elevation: 0.18
	},
	v4c: {
		count: 8,
		sizeMin: 8,
		sizeMax: 13,
		spread: 7,
		frames: 3,
		core: 1,
		seed: 3,
		upK: 0.9,
		shiftX: 4,
		deckR: 12,
		deckT: 0.2,
		tilt: 0.4,
		tallMin: 0.45,
		tallMax: 0.65,
		gold: 0.35,
		lavender: 0.1,
		elevation: 0.1
	}
};
