import type { Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene } from './kit';

/** Th-11: a toy-like cluster of material-contrasting unit cubes: a stepped white block with
 * arches, an open black cage bay with balls, OSB cubes with red rings, a slanted yellow block, a
 * blue corrugated bar on top with a helix spring, a ribbed tube to a tall terrazzo column. */
export type Th11 = Readonly<{
	/** Unit cube side in m. */
	u: number;
	/** Tall and low tier heights of the white block, in units. */
	tall: number;
	low: number;
	/** Cage bay: on the ground or lifted on a pad (units). */
	cageZ: number;
	/** Column height (units) and position. */
	columnH: number;
	column: readonly [number, number];
	/** Blue bar span along x (units) and base height. */
	barX: readonly [number, number];
	barZ: number;
	tube: boolean;
	spring: boolean;
	props: boolean;
	ribs: boolean;
	/** 'cluster' = full composition; 'blocks' = plain boxes only; 'tower' = bar stacked on cage. */
	topology: 'cluster' | 'blocks' | 'tower';
	/** Y offset of the white block, yellow block and bar in units (opens the cage's side). */
	wy: number;
	/** OSB cube x offset in units. */
	osbX: number;
	tubeR: number;
	cracks: boolean;
	ball: number;
	springR: number;
	zoom: number;
	bearing: number;
	elevation: number;
}>;

const base: Th11 = {
	u: 3,
	tall: 1.9,
	low: 1.3,
	cageZ: 0,
	columnH: 5,
	column: [1.6, -0.3],
	barX: [-2, 0.6],
	barZ: 2.65,
	tube: true,
	spring: true,
	props: true,
	ribs: true,
	topology: 'cluster',
	wy: 1,
	osbX: 0.25,
	tubeR: 0.75,
	springR: 1.05,
	zoom: 1.2,
	cracks: true,
	ball: 0.55,
	bearing: -Math.PI / 4,
	elevation: 0.6
};

const C = {
	white: look('white', { grain: { amount: 0.03, cellM: 0.3 } }),
	osb: look('osb', { grain: { amount: 0.18, cellM: 0.07 } }),
	terrazzo: look('terrazzo', { grain: { amount: 0.22, cellM: 0.1 } }),
	cage: look('charcoal', { edge: false }),
	yellow: look('yellow'),
	sun: look('sun', { edge: false }),
	blue: look('blue'),
	blueRib: look('blue', { edge: false }),
	cap: look('stone', { grain: { amount: 0.05, cellM: 0.15 } }),
	orange: look('orange', { edge: false }),
	red: look('red', { edge: false }),
	grey: look('steel', { edge: false }),
	hole: look('dark', { edge: false }),
	acrylic: look('glass', { finish: 'glass', opacity: '--alpha-glass', edge: false })
};

function arch(b: Builder, at: Vec3, normal: Vec3, w: number, h: number) {
	// A dark arched opening: a slot plus a half disc on top, set into the face.
	const [nx, ny] = normal;
	const along: Vec3 = [Math.abs(ny), Math.abs(nx), 0];
	const half = w / 2;
	const a: Vec3 = [at[0] - along[0] * half, at[1] - along[1] * half, at[2]];
	const xs = [a[0], a[0] + along[0] * w, a[0] - nx * 0.04];
	const ys = [a[1], a[1] + along[1] * w, a[1] - ny * 0.04];
	b.box(
		Math.min(...xs),
		Math.max(...xs),
		Math.min(...ys),
		Math.max(...ys),
		at[2],
		at[2] + h - half,
		C.hole
	);
	b.disc([at[0] - nx * 0.02, at[1] - ny * 0.02, at[2] + h - half], normal, half, 0.04, C.hole, 16);
}

function whiteBlock(b: Builder, q: Th11) {
	const u = q.u;
	const T = q.tall * u;
	const L = q.low * u;
	const o = q.wy * u;
	b.box(-2 * u, 0, o + u, o + 2 * u, 0, T, C.white);
	b.box(-2 * u, 0, o, o + u, 0, L, C.white);
	if (q.topology === 'blocks') return;
	if (q.cracks) crackFaces(b, q, o, T, L);
	arch(b, [-2 * u, o + 1.5 * u, 0], [-1, 0, 0], 0.9, 1.9);
	arch(b, [-2 * u, o + 0.5 * u, 0], [-1, 0, 0], 0.9, 1.9);
	arch(b, [-1.2 * u, o + u, L], [0, -1, 0], 0.9, 1.6);
	arch(b, [-0.6 * u, o, 0], [0, -1, 0], 0.9, 1.9);
	arch(b, [-1.5 * u, o, 0], [0, -1, 0], 0.9, 1.9);
	// Acrylic steps on the low terrace and at the foot.
	for (let k = 0; k < 4; k++)
		b.box(
			-0.9 * u,
			-0.5 * u,
			o + 0.15 * u + k * 0.25,
			o + 0.75 * u,
			L + k * 0.18,
			L + k * 0.18 + 0.1,
			C.acrylic
		);
	for (let k = 0; k < 4; k++)
		b.box(-1.5 * u, -1.0 * u, o - 0.35 * u + k * 0.25, o, k * 0.18, k * 0.18 + 0.1, C.acrylic);
}

const crack = look('dark', { edge: false });

/** Irregular hairline cracks on a face: (a, z) grid points jittered, joined by thin rods. */
function crackFace(
	b: Builder,
	at: (a: number, z: number) => Vec3,
	w: number,
	h: number,
	seed: number
) {
	let s = seed;
	const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
	const cols = Math.max(2, Math.round(w / 1.6));
	const rows = Math.max(2, Math.round(h / 1.6));
	const pts = (i: number, j: number): [number, number] => [
		(w * i) / cols + (i > 0 && i < cols ? (rnd() - 0.5) * 0.9 : 0),
		(h * j) / rows + (j > 0 && j < rows ? (rnd() - 0.5) * 0.9 : 0)
	];
	const grid = Array.from({ length: cols + 1 }, (_, i) =>
		Array.from({ length: rows + 1 }, (_, j) => pts(i, j))
	);
	for (let i = 0; i <= cols; i++)
		for (let j = 0; j <= rows; j++) {
			const [a, z] = grid[i][j];
			if (i < cols && j > 0 && j < rows && rnd() < 0.75)
				b.rod(at(a, z), at(...grid[i + 1][j]), 0.025, crack, 4);
			if (j < rows && i > 0 && i < cols && rnd() < 0.75)
				b.rod(at(a, z), at(...grid[i][j + 1]), 0.025, crack, 4);
		}
}

function crackFaces(b: Builder, q: Th11, o: number, T: number, L: number) {
	const u = q.u;
	crackFace(b, (a, z) => [-2 * u - 0.03, o + 2 * u - a, z], u, T, 11);
	crackFace(b, (a, z) => [-2 * u - 0.03, o + u - a, z], u, L, 13);
	crackFace(b, (a, z) => [-2 * u + a, o - 0.03, z], 2 * u, L, 23);
	crackFace(b, (a, z) => [-2 * u + a, o + u - 0.03, L + z], 2 * u, T - L, 37);
	crackFace(b, (a, z) => [-2 * u + a, o + z, L + 0.03], 2 * u, u, 41);
}

function cage(b: Builder, q: Th11, x0: number, y0: number, z0: number) {
	const u = q.u;
	const t = 0.14;
	const g = [0, 0.5, 1];
	for (const a of g)
		for (const c of g) {
			// Bars along x, y and z through the 3x3 grid on the cube's faces.
			if ((a === 0.5 && c === 0.5) || false) continue;
			b.box(
				x0,
				x0 + u,
				y0 + a * u - t / 2,
				y0 + a * u + t / 2,
				z0 + c * u - t / 2,
				z0 + c * u + t / 2,
				C.cage
			);
			b.box(
				x0 + a * u - t / 2,
				x0 + a * u + t / 2,
				y0,
				y0 + u,
				z0 + c * u - t / 2,
				z0 + c * u + t / 2,
				C.cage
			);
			b.box(
				x0 + a * u - t / 2,
				x0 + a * u + t / 2,
				y0 + c * u - t / 2,
				y0 + c * u + t / 2,
				z0,
				z0 + u,
				C.cage
			);
		}
	const balls: [number, number, number, boolean][] = [
		[0.25, 0.75, 0.6, true],
		[0.7, 0.25, 0.55, false],
		[0.55, 0.3, 0.75, true],
		[0.3, 0.3, 0.2, true],
		[0.7, 0.3, 0.2, false],
		[0.3, 0.7, 0.2, false],
		[0.7, 0.7, 0.22, true],
		[0.5, 0.5, 0.45, true],
		[0.35, 0.55, 0.55, false]
	];
	for (const [fx, fy, fz, red] of balls)
		b.sphere([x0 + fx * u, y0 + fy * u, z0 + fz * u], q.ball, red ? C.red : C.sun);
}

function osbCube(b: Builder, q: Th11, x0: number, y0: number, z0: number, s: number, ring: Vec3) {
	b.box(x0, x0 + s, y0, y0 + s, z0, z0 + s, C.osb);
	const c: Vec3 = [x0 + s / 2, y0 + s / 2, z0 + s / 2];
	const at: Vec3 = [c[0] + (ring[0] * s) / 2, c[1] + (ring[1] * s) / 2, c[2]];
	b.disc(at, ring, s * 0.2, 0.3, C.red, 24);
	b.disc([at[0] + ring[0] * 0.16, at[1] + ring[1] * 0.16, at[2]], ring, s * 0.13, 0.04, C.hole, 20);
}

function yellowBlock(b: Builder, q: Th11) {
	const u = q.u;
	const z0 = q.low * u;
	// Side profile in (y, z): vertical back, slanted front face.
	b.extrude(
		[
			[0, 0],
			[u, 0],
			[u, u],
			[0.35 * u, u]
		],
		[-u, q.wy * u, z0],
		[0, 1, 0],
		[0, 0, 1],
		[1, 0, 0],
		1.15 * u,
		C.yellow
	);
	// Big hole on the slanted face and dot perforation on the side.
	const o = q.wy * u;
	b.disc([-0.42 * u, o + 0.2 * u, z0 + 0.5 * u], [0, -0.85, 0.5], 0.28 * u, 0.12, C.hole, 24);
	for (let i = 0; i < 4; i++)
		for (let j = 0; j < 4; j++)
			b.disc(
				[-u - 0.01, o + (0.4 + i * 0.17) * u, z0 + (0.15 + j * 0.22) * u],
				[-1, 0, 0],
				0.07,
				0.03,
				C.sun,
				8
			);
	// Small ribbed orange chimney.
	b.column(-0.45 * u, o + 0.7 * u, 0.32, z0 + u, z0 + u + 0.9, C.orange, 14);
}

function blueBar(b: Builder, q: Th11) {
	const u = q.u;
	const [xa, xb] = [q.barX[0] * u, q.barX[1] * u];
	const z0 = q.barZ * u;
	const z1 = z0 + u * 0.95;
	const y0 = (q.wy + 1) * u;
	b.box(xa, xb, y0, y0 + u, z0, z1, C.blue);
	if (q.ribs)
		for (let z = z0 + 0.25; z < z1 - 0.1; z += 0.42) {
			b.box(xa - 0.09, xb + 0.09, y0 - 0.09, y0, z - 0.09, z + 0.09, C.blueRib);
			b.box(xa - 0.09, xa, y0, y0 + u, z - 0.09, z + 0.09, C.blueRib);
		}
	// Concrete cap slab with a raised rim.
	b.box(xa + 0.2, xb + 0.1, y0 + 0.25, y0 + u - 0.1, z1, z1 + 0.35, C.cap);
	// Dark mouth where the tube leaves.
	b.box(xb - 2.0, xb - 0.3, y0 - 0.1, y0, z0 + 0.3, z1 - 0.3, C.hole);
	return { z0, z1, xb, y0 };
}

function spring(b: Builder, q: Th11, c: Vec3, r: number, h: number, turns: number) {
	const path: Vec3[] = [];
	const n = turns * 24;
	for (let i = 0; i <= n; i++) {
		const a = (i / 24) * Math.PI * 2;
		path.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + (h * i) / n]);
	}
	b.tube(path, 0.26, C.yellow, 10);
}

function tube(b: Builder, from: Vec3, to: Vec3, R: number) {
	// Ribbed orange tube: a core rod plus fins, wrapped by grey rings.
	b.rod(from, to, R, C.orange, 18);
	const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
	for (let k = 1; k < 18; k++) {
		const t = k / 18;
		const p: Vec3 = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
		const q2: Vec3 = [p[0] + d[0] * 0.012, p[1] + d[1] * 0.012, p[2] + d[2] * 0.012];
		b.rod(p, q2, R * 1.3, C.orange, 18);
	}
	for (const t of [0.25, 0.5, 0.75]) {
		const p: Vec3 = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
		const len = Math.hypot(...d);
		const dn: Vec3 = [d[0] / len, d[1] / len, d[2] / len];
		const ring: Vec3[] = [];
		const helper: Vec3 = [0, 0, 1];
		const ux: Vec3 = [
			helper[1] * dn[2] - helper[2] * dn[1],
			helper[2] * dn[0] - helper[0] * dn[2],
			helper[0] * dn[1] - helper[1] * dn[0]
		];
		const ul = Math.hypot(...ux);
		const u1: Vec3 = [ux[0] / ul, ux[1] / ul, ux[2] / ul];
		const v1: Vec3 = [
			dn[1] * u1[2] - dn[2] * u1[1],
			dn[2] * u1[0] - dn[0] * u1[2],
			dn[0] * u1[1] - dn[1] * u1[0]
		];
		for (let i = 0; i <= 24; i++) {
			const a = (i / 24) * Math.PI * 2;
			ring.push([
				p[0] + (u1[0] * Math.cos(a) + v1[0] * Math.sin(a)) * R * 2,
				p[1] + (u1[1] * Math.cos(a) + v1[1] * Math.sin(a)) * R * 2,
				p[2] + (u1[2] * Math.cos(a) + v1[2] * Math.sin(a)) * R * 2
			]);
		}
		b.tube(ring, 0.12, C.grey, 8);
	}
}

function column(b: Builder, q: Th11) {
	const u = q.u;
	const [cx, cy] = [q.column[0] * u, q.column[1] * u];
	const r = 0.42 * u;
	const h = q.columnH * u;
	b.column(cx, cy, r, 0, h * 0.62, C.terrazzo, 28);
	b.column(cx, cy, r, h * 0.62 + 0.05, h, C.terrazzo, 28);
	// Slots on the front.
	for (const z of [0.25, 0.55])
		b.box(cx - r - 0.02, cx - r + 0.25, cy - 0.3, cy + 0.3, h * z, h * z + 1.2, C.hole);
	return { cx, cy, r, h };
}

function tree(b: Builder, x: number, y: number, s: number) {
	b.column(x, y, 0.12 * s, 0, 0.5 * s, look('osb', { edge: false }), 8);
	for (let k = 0; k < 6; k++) {
		const r = (0.9 - k * 0.13) * s;
		b.column(x, y, r, 0.4 * s + k * 0.3 * s, 0.4 * s + k * 0.3 * s + 0.26 * s, C.orange, 16);
	}
}

function props(b: Builder, q: Th11) {
	const u = q.u;
	tree(b, 2.6 * u, -0.4 * u, 1.1);
	tree(b, 1.2 * u, -1.5 * u, 1.2);
	for (const [x, y, z, r, c] of [
		[-2.6, -0.4, 0, 0.55, C.red],
		[-2.2, -0.9, 0, 0.3, C.orange],
		[0.4, -1.8, 0, 0.3, C.red],
		[-1.2, q.wy + 1.4, q.tall, 0.45, C.red],
		[-0.7, q.wy + 1.7, q.tall, 0.42, C.orange]
	] as const)
		b.sphere([x * u, y * u, z * u + r], r, c);
	for (const [x, y] of [
		[-2.4, -0.7],
		[0.2, -1.3],
		[-1.0, 1.7]
	])
		b.column(
			x * u,
			y * u,
			0.12,
			y > 1 ? q.tall * u : 0,
			(y > 1 ? q.tall * u : 0) + 0.45,
			C.sun,
			10
		);
}

export function th11(p: Partial<Th11> = {}, id = 'th-11'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const u = q.u;
	whiteBlock(b, q);
	if (q.cageZ > 0) b.box(0, u, 0, u, 0, q.cageZ * u, C.osb);
	if (q.topology === 'blocks') b.box(0, u, 0, u, 0, u, C.cage);
	else cage(b, q, 0, 0, q.cageZ * u);
	if (q.topology === 'blocks') b.box(q.osbX * u, q.osbX * u + u, -u, 0, 0, u, C.osb);
	else osbCube(b, q, q.osbX * u, -u, 0, u, [-1, 0, 0]);
	if (q.topology === 'tower') {
		// Wild variant: bar stacked straight over the cage.
		b.box(0, u, 0, u, u + q.cageZ * u, 2 * u + q.cageZ * u, C.yellow);
	} else yellowBlock(b, q);
	osbCube(b, q, -2 * u, (q.wy + 1) * u, q.tall * u, (q.barZ - q.tall) * u, [0, -1, 0]);
	const bar = blueBar(b, q);
	const col = column(b, q);
	if (q.spring)
		spring(
			b,
			q,
			[-2 * u - 0.2, bar.y0 + 0.5 * u, q.tall * u + 0.3],
			q.springR,
			bar.z1 - q.tall * u,
			5
		);
	if (q.tube)
		tube(
			b,
			[bar.xb - 1.15, bar.y0 - 0.2, bar.z0 + 1.4],
			[col.cx - col.r * 0.6, col.cy + col.r * 0.6, bar.z0 + 0.6],
			q.tubeR
		);
	if (q.props) props(b, q);
	return {
		id,
		title: 'Material cubes with cage bay and tube',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(0.5)
	};
}

const r1 = {
	wy: 0,
	osbX: 0,
	tubeR: 0.42,
	springR: 0.75,
	zoom: 1,
	cracks: false,
	ball: 0.42
} as const;
const r2 = { zoom: 1.5, cracks: false, ball: 0.42 } as const;

export const th11Variants: Record<string, Partial<Th11>> = {
	v1a: { ...r1, topology: 'blocks', tube: false, spring: false, props: false, ribs: false },
	v1b: { ...r1, props: false },
	v1c: { ...r1 },
	v1d: { ...r1, cageZ: 0.4, columnH: 4.4, column: [1.8, 0] },
	v1e: { ...r1, topology: 'tower', barX: [-2, 1], tube: false },
	v1f: { ...r1, tall: 2.2, low: 1.1, barZ: 2.95, elevation: 0.7 },
	// Round 2: parents v1c (full cluster) and v1d (lifted cage); cage side opened by shifting
	// the white block back one unit.
	v2a: { ...r2 },
	v2b: { ...r2, cageZ: 0.35, columnH: 4.6, column: [1.8, -0.1] },
	v2c: { ...r2, column: [1.9, 0.2], barX: [-2, 0.8], tubeR: 0.9, elevation: 0.68 },
	v2d: { ...r2, topology: 'tower', wy: 1, barX: [-2, 1], tube: true },
	// Round 3: parents v2b (lifted cage) and v2c (fat tube); cracks and bigger balls.
	v3a: { cageZ: 0.35, columnH: 4.6, column: [1.8, -0.1] },
	v3b: { cageZ: 0.35, column: [1.9, 0.2], barX: [-2, 0.8], tubeR: 0.9, elevation: 0.68 },
	v3c: {
		cageZ: 0.35,
		columnH: 4.6,
		column: [1.6, -0.2],
		tubeR: 0.85,
		elevation: 0.66,
		springR: 0.95
	},
	v3d: { cageZ: 1, columnH: 5.4, column: [2.2, 0.4], low: 1.1, tall: 2.1, barZ: 2.9 },
	// Final: v3c (fat tube, lifted cage) slightly tighter framing.
	v4a: {
		cageZ: 0.35,
		columnH: 4.6,
		column: [1.6, -0.2],
		tubeR: 0.85,
		elevation: 0.66,
		springR: 0.95,
		zoom: 1.3
	}
};
