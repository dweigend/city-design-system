import type { Vec3 } from '$lib/core/geometry';
import { Builder, look, rng, roundRect, type LabScene } from './kit';

/** Th-13: a tall milky-white gridded steel plug-in tower; canary-yellow cabins, balconies and
 * pods plug into selected bays; pale-blue service pipes climb the faces; two elevated skytracks
 * and a yellow walkway with stairs dock into its lower sides. */
export type Th13 = Readonly<{
	bays: number;
	bayM: number;
	floorM: number;
	levels: number;
	/** Share of facade bays that get a yellow plug-in. */
	fill: number;
	/** Cantilever of yellow cabins beyond the facade in m. */
	cantilever: number;
	/** Milky infill: 'panels' = translucent bay panels, 'core' = one translucent core, 'none'. */
	infill: 'panels' | 'core' | 'none';
	pipes: number;
	pipeR: number;
	/** Skytrack deck heights in m (left track along +y, right track along -y). */
	trackA: number;
	trackB: number;
	trackLen: number;
	walkway: boolean;
	cranes: boolean;
	/** Share of the tower height kept in the camera focus; 0 frames everything. */
	crop: number;
	/** Share of infill panels that read as milky acrylic instead of clear. */
	opaque: number;
	/** Levels below this stay free of yellow plug-ins. */
	freeBelow: number;
	seed: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th13 = {
	bays: 3,
	bayM: 3.4,
	floorM: 3.4,
	levels: 16,
	fill: 0.32,
	cantilever: 1.2,
	infill: 'panels',
	pipes: 4,
	pipeR: 0.45,
	trackA: 12,
	trackB: 8,
	trackLen: 30,
	walkway: true,
	cranes: true,
	crop: 0,
	opaque: 0,
	freeBelow: 1,
	seed: 13,
	bearing: -0.72,
	elevation: 0.55,
	zoom: 1
};

const C = {
	frame: look('milk', { edge: false }),
	milk: look('milk', { finish: 'glass', opacity: '--alpha-hull', edge: false }),
	acrylic: look('milk', { finish: 'glass', opacity: '--alpha-acrylic', edge: false }),
	yellow: look('canary'),
	dark: look('dark', { edge: false }),
	pipe: look('pipe'),
	track: look('track'),
	ground: look('paper', { edge: false }),
	rail: look('steel', { edge: false })
};

function tower(b: Builder, p: Th13) {
	const W = p.bays * p.bayM;
	const H = p.levels * p.floorM;
	const s = 0.18;
	for (let i = 0; i <= p.bays; i++)
		for (let j = 0; j <= p.bays; j++) {
			const outer = i === 0 || j === 0 || i === p.bays || j === p.bays;
			if (!outer) continue;
			b.box(i * p.bayM - s, i * p.bayM + s, j * p.bayM - s, j * p.bayM + s, 0, H + 0.4, C.frame);
		}
	for (let l = 0; l <= p.levels; l++) {
		const z = l * p.floorM;
		for (const y of [0, W]) b.box(0, W, y - 0.12, y + 0.12, z - 0.22, z, C.frame);
		for (const x of [0, W]) b.box(x - 0.12, x + 0.12, 0, W, z - 0.22, z, C.frame);
	}
	if (p.infill === 'core') b.box(0.4, W - 0.4, 0.4, W - 0.4, 0, H, C.milk);
	if (p.infill === 'panels') {
		const r = rng(p.seed + 99);
		for (let l = 0; l < p.levels; l++)
			for (let i = 0; i < p.bays; i++) {
				const z = l * p.floorM;
				const lk = () => (r() < p.opaque ? C.acrylic : C.milk);
				if (r() < 0.75)
					b.box(i * p.bayM + 0.1, (i + 1) * p.bayM - 0.1, 0.02, 0.08, z, z + p.floorM - 0.22, lk());
				if (r() < 0.75)
					b.box(0.02, 0.08, i * p.bayM + 0.1, (i + 1) * p.bayM - 0.1, z, z + p.floorM - 0.22, lk());
			}
		b.box(
			0.6,
			W - 0.6,
			0.6,
			W - 0.6,
			0,
			H,
			look('milk', { finish: 'glass', opacity: '--alpha-trace' })
		);
	}
}

/** Yellow plug-ins on the two visible faces (-y front, -x side). */
function plugins(b: Builder, p: Th13) {
	const r = rng(p.seed);
	for (let l = p.freeBelow; l < p.levels; l++)
		for (let i = 0; i < p.bays; i++)
			for (const face of ['y', 'x'] as const) {
				if (r() > p.fill) continue;
				const z = l * p.floorM;
				const a = i * p.bayM + 0.15;
				const c = (i + 1) * p.bayM - 0.15;
				const kind = r();
				const out = p.cantilever * (0.4 + r());
				const box = (d0: number, d1: number, z0: number, z1: number, lk = C.yellow) =>
					face === 'y' ? b.box(a, c, d0, d1, z0, z1, lk) : b.box(d0, d1, a, c, z0, z1, lk);
				if (kind < 0.45) {
					// Cabin: a yellow box pushing out of the bay with a dark window.
					box(-out, p.bayM * 0.8, z, z + p.floorM - 0.35);
					const m = 0.5;
					if (face === 'y') b.box(a + m, c - m, -out - 0.05, -out, z + 0.9, z + 2.3, C.dark);
					else b.box(-out - 0.05, -out, a + m, c - m, z + 0.9, z + 2.3, C.dark);
				} else if (kind < 0.75) {
					// Balcony deck with a yellow parapet.
					box(-out - 0.4, 0.2, z - 0.25, z);
					box(-out - 0.4, -out - 0.25, z, z + 1.0);
					box(0.3, p.bayM * 0.7, z, z + p.floorM - 0.35);
				} else {
					// Rounded pod clipped onto the face.
					const mid = (a + c) / 2;
					const cen: Vec3 = face === 'y' ? [mid, -out * 0.5, z + 1.3] : [-out * 0.5, mid, z + 1.3];
					const w: Vec3 = face === 'y' ? [0, 1, 0] : [1, 0, 0];
					const u: Vec3 = face === 'y' ? [-1, 0, 0] : [0, 1, 0];
					b.extrude(
						roundRect(2.2, 2.2, 0.9, 4),
						[cen[0] - w[0] * out, cen[1] - w[1] * out, cen[2]],
						u,
						[0, 0, 1],
						w,
						out + 0.8,
						C.yellow
					);
				}
			}
}

function pipes(b: Builder, p: Th13) {
	const W = p.bays * p.bayM;
	const H = p.levels * p.floorM;
	const spots: Vec3[] = [
		[p.bayM * 1.0, -0.9, 0],
		[p.bayM * 2.0 + 0.8, -0.9, 0],
		[-0.9, p.bayM * 1.5, 0],
		[W + 0.9, p.bayM * 0.5, 0],
		[-0.9, p.bayM * 2.6, 0]
	];
	spots.slice(0, p.pipes).forEach(([x, y], k) => {
		const top = H + 2 + (k % 2) * 3;
		b.rod([x, y, 0], [x, y, top], p.pipeR, C.pipe, 16);
		for (let z = 4; z < top; z += 7) b.ring([x, y, z], [0, 0, 1], p.pipeR + 0.06, 0.06, C.pipe, 12);
		if (k === 0) {
			// Hooked pipe head bending back down.
			const path: Vec3[] = [];
			for (let i = 0; i <= 8; i++) {
				const t = (i / 8) * Math.PI;
				path.push([x - 1.6 + Math.cos(t) * 1.6, y, top + Math.sin(t) * 1.6]);
			}
			path.push([x - 3.2, y, top - 6]);
			b.tube(path, p.pipeR, C.pipe, 12);
		}
	});
}

function track(b: Builder, p: Th13, from: Vec3, dir: Vec3, len: number) {
	const [x0, y0, z] = from;
	const x1 = x0 + dir[0] * len;
	const y1 = y0 + dir[1] * len;
	const half = 1.3;
	const along = dir[0] !== 0;
	const [ax, bx] = along ? [Math.min(x0, x1), Math.max(x0, x1)] : [x0 - half, x0 + half];
	const [ay, by] = along ? [y0 - half, y0 + half] : [Math.min(y0, y1), Math.max(y0, y1)];
	b.box(ax, bx, ay, by, z - 1.1, z, C.track);
	// Side kerbs.
	if (along) for (const y of [ay, by - 0.2]) b.box(ax, bx, y, y + 0.2, z, z + 0.6, C.track);
	else for (const x of [ax, bx - 0.2]) b.box(x, x + 0.2, ay, by, z, z + 0.6, C.track);
	for (let d = 4; d < len; d += 7) {
		const px = x0 + dir[0] * d;
		const py = y0 + dir[1] * d;
		b.box(px - 0.45, px + 0.45, py - 0.45, py + 0.45, 0, z - 1.1, C.track);
	}
}

function walkway(b: Builder, p: Th13) {
	const z = 3.4;
	const y0 = p.bayM * 0.8;
	// Elevated yellow walkway from the -x face, a landing, then a stair down to the ground.
	b.box(-12, 0, y0 - 0.8, y0 + 0.8, z - 0.5, z, C.yellow);
	for (const y of [y0 - 0.8, y0 + 0.65]) b.box(-12, 0, y, y + 0.15, z, z + 1.0, C.yellow);
	b.box(-15, -12, y0 - 0.8, y0 + 2.4, z - 0.5, z, C.yellow);
	b.steps([-15, y0 + 2.4, 0], [0, 1], 6, z, 1.6, 10, C.yellow, 0.3, true);
	b.box(-14, -13, y0 - 0.5, y0 + 0.5, 0, z - 0.5, C.yellow);
	// Small yellow arrival platform at the tower foot.
	b.box(1, 7, -6, -2, 0, 0.6, C.yellow);
	b.steps([1, -6, 0], [1, 0], 3, 0.6, 1.2, 3, C.yellow, 0.2, true);
}

function cranes(b: Builder, p: Th13) {
	const W = p.bays * p.bayM;
	const jibs: [number, number][] = [
		[p.floorM * 13 + 1, 1],
		[p.floorM * 8 + 1, 2]
	];
	for (const [z, k] of jibs) {
		const x = k * p.bayM * 0.5 + 0.5;
		b.beam([x, 0, z], [x - 3.2, -3.8, z + 1.8], 0.35, C.yellow);
		b.box(x - 3.4, x - 3.0, -4.0, -3.6, z - 1.2, z + 1.8, C.yellow);
	}
	void W;
}

export function th13(p: Partial<Th13> = {}, id = 'th-13'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const W = q.bays * q.bayM;
	b.box(-q.trackLen * 0.6, W + 14, -q.trackLen * 0.7, W + q.trackLen * 0.6, -0.3, 0, C.ground);
	tower(b, q);
	plugins(b, q);
	pipes(b, q);
	// Left track docks into the -x face and runs back along +y; right track docks into the -y
	// face and runs toward the viewer along -y.
	track(b, q, [-1.3 - 0.2, W * 0.55, q.trackA], [0, 1, 0], q.trackLen);
	b.box(-3, 0, W * 0.55 - 1.3, W * 0.55 + 1.3, q.trackA - 1.1, q.trackA, C.track);
	track(b, q, [W * 0.55, -0.2, q.trackB], [0, -1, 0], q.trackLen);
	if (q.walkway) walkway(b, q);
	if (q.cranes) cranes(b, q);
	return {
		id,
		title: 'Plug-in tower with skytracks',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: q.crop
			? { min: [-12, -16, 0], max: [W + 8, W + 10, q.levels * q.floorM * q.crop] }
			: b.bounds(1)
	};
}

export const th13Variants: Record<string, Partial<Th13>> = {
	v1a: { fill: 0.25, infill: 'none', pipes: 2, walkway: false, cranes: false },
	v1b: {},
	v1c: { infill: 'core', fill: 0.4 },
	v1d: { bays: 2, bayM: 4.2, levels: 18, seed: 5 },
	v1e: { trackA: 16, trackB: 11, trackLen: 40, fill: 0.38, seed: 8 },
	v1f: { bearing: -0.9, elevation: 0.45, cantilever: 2.2 },
	// Round 2: parents v1b and v1e; tight crop on tower and tracks, wider bays, fatter pipes.
	v2a: { crop: 0.85, bayM: 4.4, levels: 14, pipeR: 0.65, pipes: 5 },
	v2b: {
		crop: 0.85,
		bayM: 4.4,
		levels: 14,
		pipeR: 0.65,
		pipes: 5,
		trackA: 16,
		trackB: 11,
		trackLen: 26,
		fill: 0.4,
		seed: 8
	},
	v2c: {
		crop: 0.75,
		bayM: 4.4,
		levels: 15,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.42,
		cantilever: 1.8,
		infill: 'core',
		seed: 8
	},
	// Wild: two bays wide and very tall, steep view.
	v2d: {
		crop: 0.8,
		bays: 2,
		bayM: 5.2,
		levels: 16,
		pipeR: 0.7,
		pipes: 5,
		fill: 0.5,
		cantilever: 2,
		elevation: 0.68,
		seed: 4
	},
	// Round 3: parents v2a and v2c; milky acrylic panels, sparser yellow, closer crop, longer tracks.
	v3a: {
		bayM: 4.4,
		levels: 14,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.26,
		cantilever: 1.8,
		opaque: 0.45,
		freeBelow: 2,
		trackLen: 40,
		zoom: 1.45
	},
	v3b: {
		bayM: 4.4,
		levels: 15,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.3,
		cantilever: 1.8,
		opaque: 0.6,
		freeBelow: 2,
		trackLen: 40,
		trackA: 14,
		trackB: 9,
		seed: 8,
		zoom: 1.45
	},
	v3c: {
		bayM: 4.4,
		levels: 15,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.34,
		cantilever: 2,
		infill: 'core',
		freeBelow: 2,
		trackLen: 40,
		seed: 8,
		zoom: 1.45
	},
	// Wild: steep high view, very tall slim tower.
	// Round 4: v3b and v3a cropped tight so the tower runs out of the top like the reference.
	v4a: {
		bayM: 4.4,
		levels: 15,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.3,
		cantilever: 1.8,
		opaque: 0.6,
		freeBelow: 2,
		trackLen: 40,
		trackA: 14,
		trackB: 9,
		seed: 8,
		crop: 0.72,
		zoom: 1.5
	},
	v4b: {
		bayM: 4.4,
		levels: 15,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.3,
		cantilever: 1.8,
		opaque: 0.6,
		freeBelow: 2,
		trackLen: 40,
		trackA: 14,
		trackB: 9,
		seed: 8,
		crop: 0.85,
		zoom: 1.25
	},
	v4c: {
		bayM: 4.4,
		levels: 14,
		pipeR: 0.65,
		pipes: 5,
		fill: 0.26,
		cantilever: 1.8,
		opaque: 0.45,
		freeBelow: 2,
		trackLen: 40,
		crop: 0.8,
		zoom: 1.35,
		elevation: 0.6
	},
	v3d: {
		bayM: 4,
		levels: 20,
		pipeR: 0.6,
		pipes: 5,
		fill: 0.28,
		cantilever: 2,
		opaque: 0.5,
		freeBelow: 3,
		trackLen: 40,
		trackA: 15,
		trackB: 10,
		elevation: 0.62,
		bearing: -0.62,
		zoom: 1.5,
		seed: 21
	}
};
