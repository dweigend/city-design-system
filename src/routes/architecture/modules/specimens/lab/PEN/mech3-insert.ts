import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, Builder, look, type LabCamera, type LabScene, type Look } from '../../../lab/kit';
import { hullGlass, pocketLiner, shadowLiner, studioGrid, v4Stair, wedgeStair } from './mech1-priority';

/** PEN mechanism 3 — insertion as an operation (catalogue B4/X "penetration").
 * `insertVolume(host, guest, spec)` pushes a guest body through one named host face by a depth
 * and carves the exact seam out of the host with 3D box difference. `carveVolume` is the same
 * difference without a guest (windows, trays, loggias). `emitWeldedSolid` draws a solid as one
 * boundary-only mesh on its compressed coordinate grid: no internal split lines, no T-junctions. */

/** Axis-aligned box as [x0, x1, y0, y1, z0, z1]. */
export type Box3 = readonly [number, number, number, number, number, number];

export type Face = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

/** A body as a list of axis-aligned boxes (overlaps allowed; emission uses their union). */
export type Solid = Readonly<{ id: string; boxes: readonly Box3[]; look: Look }>;

export type InsertMode = 'recess' | 'pierce' | 'sink';

export type InsertSpec = Readonly<{
	/** Host face the guest enters through. */
	face: Face;
	/** How far the guest's leading end reaches inside the face plane. */
	depthM: number;
	/** Shadow gap carved around the guest on its side and bottom walls. */
	clearanceM?: number;
	/** sink: guest stays, host is carved open to the outside (default).
	 * pierce: the carve runs through the whole host along the face axis.
	 * recess: guest is a void; only the pocket remains. */
	mode?: InsertMode;
	/** Face plane override (e.g. a carved roof deck below the parapet top). */
	planeM?: number;
}>;

export type InsertResult = Readonly<{ host: Solid; guest: Solid; seamBox: Box3 }>;

const Q = 1e4;
const snap = (v: number) => Math.round(v * Q) / Q;
const AXIS = { x: 0, y: 1, z: 2 } as const;

function faceAxis(face: Face): [axis: 0 | 1 | 2, sign: 1 | -1] {
	return [AXIS[face[1] as 'x' | 'y' | 'z'], face[0] === '+' ? 1 : -1];
}

const lo = (b: Box3, a: number) => b[2 * a];
const hi = (b: Box3, a: number) => b[2 * a + 1];

function withAxis(b: Box3, a: number, min: number, max: number): Box3 {
	const out = [...b] as [number, number, number, number, number, number];
	out[2 * a] = min;
	out[2 * a + 1] = max;
	return out;
}

export function isEmptyBox(b: Box3): boolean {
	return b[1] - b[0] <= 1e-6 || b[3] - b[2] <= 1e-6 || b[5] - b[4] <= 1e-6;
}

export function intersectBox(a: Box3, b: Box3): Box3 {
	return [
		Math.max(a[0], b[0]), Math.min(a[1], b[1]),
		Math.max(a[2], b[2]), Math.min(a[3], b[3]),
		Math.max(a[4], b[4]), Math.min(a[5], b[5])
	];
}

export function boundsOf(boxes: readonly Box3[]): Box3 {
	const m = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
	for (const b of boxes)
		for (let a = 0; a < 3; a++) {
			m[2 * a] = Math.min(m[2 * a], lo(b, a));
			m[2 * a + 1] = Math.max(m[2 * a + 1], hi(b, a));
		}
	return m as unknown as Box3;
}

/** Exact difference a − cut as at most six disjoint boxes (x slabs, then y, then z). */
export function subtractBox(a: Box3, cut: Box3): Box3[] {
	if (isEmptyBox(intersectBox(a, cut))) return [a];
	const out: Box3[] = [];
	let core = a;
	for (let ax = 0; ax < 3; ax++) {
		const [c0, c1] = [Math.max(lo(core, ax), lo(cut, ax)), Math.min(hi(core, ax), hi(cut, ax))];
		if (c0 > lo(core, ax)) out.push(withAxis(core, ax, lo(core, ax), c0));
		if (c1 < hi(core, ax)) out.push(withAxis(core, ax, c1, hi(core, ax)));
		core = withAxis(core, ax, c0, c1);
	}
	return out.filter((b) => !isEmptyBox(b));
}

/** Removes every cut box from the solid. */
export function carveVolume(solid: Solid, ...cuts: Box3[]): Solid {
	let boxes: Box3[] = [...solid.boxes];
	for (const cut of cuts) boxes = boxes.flatMap((b) => subtractBox(b, cut));
	return { ...solid, boxes };
}

export function translateSolid(solid: Solid, axis: number, d: number): Solid {
	return { ...solid, boxes: solid.boxes.map((b) => withAxis(b, axis, lo(b, axis) + d, hi(b, axis) + d)) };
}

/** Inserts the guest through a host face: snaps it to `depthM` behind the face plane, then
 * carves the guest (plus clearance on side and bottom walls) out of the host. */
export function insertVolume(host: Solid, guest: Solid, spec: InsertSpec): InsertResult {
	const { face, depthM, clearanceM = 0, mode = 'sink' } = spec;
	const [ax, sign] = faceAxis(face);
	const hb = boundsOf(host.boxes);
	const plane = spec.planeM ?? (sign > 0 ? hi(hb, ax) : lo(hb, ax));
	const lead = sign > 0 ? lo(boundsOf(guest.boxes), ax) : hi(boundsOf(guest.boxes), ax);
	const placed = translateSolid(guest, ax, snap(plane - sign * depthM - lead));
	const cuts = placed.boxes.map((g) => carveBoxFor(g, hb, ax, sign, clearanceM, mode));
	const seamBox = intersectBox(boundsOf(placed.boxes), hb);
	return {
		host: carveVolume(host, ...cuts),
		guest: mode === 'recess' ? { ...placed, boxes: [] } : placed,
		seamBox
	};
}

function carveBoxFor(g: Box3, hb: Box3, ax: number, sign: 1 | -1, gap: number, mode: InsertMode): Box3 {
	let c = [...g] as [number, number, number, number, number, number];
	for (let a = 0; a < 3; a++) {
		c[2 * a] -= gap;
		c[2 * a + 1] += gap;
	}
	// Open to the outside: no gap on the outward end, which runs past the host face.
	if (sign > 0) c[2 * ax + 1] = Math.max(hi(g, ax), hi(hb, ax));
	else c[2 * ax] = Math.min(lo(g, ax), lo(hb, ax));
	if (mode === 'pierce') c = [...withAxis(c, ax, Math.min(c[2 * ax], lo(hb, ax)), Math.max(c[2 * ax + 1], hi(hb, ax)))];
	return c;
}

/** Emits the union of a solid's boxes as one boundary-only mesh. Every box corner becomes a grid
 * line on all faces, so coplanar pieces share vertices and leave no seams or T-junctions. */
export function emitWeldedSolid(b: Builder, solid: Solid, crease = 0.6): Builder {
	const boxes = solid.boxes.map((x) => x.map(snap) as unknown as Box3).filter((x) => !isEmptyBox(x));
	if (!boxes.length) return b;
	const grid = [0, 1, 2].map((a) => [...new Set(boxes.flatMap((x) => [lo(x, a), hi(x, a)]))].sort((p, q) => p - q));
	const n = grid.map((g) => g.length - 1);
	const cell = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
	const filled = new Uint8Array(n[0] * n[1] * n[2]);
	for (const x of boxes) {
		const r = [0, 1, 2].map((a) => [grid[a].indexOf(lo(x, a)), grid[a].indexOf(hi(x, a))]);
		for (let k = r[2][0]; k < r[2][1]; k++)
			for (let j = r[1][0]; j < r[1][1]; j++) for (let i = r[0][0]; i < r[0][1]; i++) filled[cell(i, j, k)] = 1;
	}
	const solidAt = (c: number[]) => c.every((v, a) => v >= 0 && v < n[a]) && filled[cell(c[0], c[1], c[2])] === 1;
	const positions: number[] = [];
	const indices: number[] = [];
	const ids = new Map<string, number>();
	const vertex = (g: number[]) => {
		const key = g.join(',');
		let id = ids.get(key);
		if (id === undefined) {
			id = positions.length / 3;
			ids.set(key, id);
			positions.push(grid[0][g[0]], grid[1][g[1]], grid[2][g[2]]);
		}
		return id;
	};
	for (let k = 0; k < n[2]; k++)
		for (let j = 0; j < n[1]; j++)
			for (let i = 0; i < n[0]; i++) {
				if (!filled[cell(i, j, k)]) continue;
				for (let a = 0; a < 3; a++)
					for (const s of [1, -1]) {
						const c = [i, j, k];
						c[a] += s;
						if (solidAt(c)) continue;
						const [u, v] = [(a + 1) % 3, (a + 2) % 3];
						const corner = (du: number, dv: number) => {
							const g = [i, j, k];
							g[a] += s > 0 ? 1 : 0;
							g[u] += du;
							g[v] += dv;
							return vertex(g);
						};
						const quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
						if (s < 0) quad.reverse();
						indices.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
					}
			}
	return b.add({ kind: 'mesh', positions, indices }, solid.look, crease);
}

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 => [x0, x1, y0, y1, z0, z1];
const solid = (id: string, look: Look, ...boxes: Box3[]): Solid => ({ id, look, boxes });

// ---------------------------------------------------------------- th-26 ----------------------

const CAMERA: LabCamera = { bearing: -0.68, elevation: 0.45, fill: 0.88, zoom: 1.0 };

const L = {
	concrete: look('concrete', { grain: { amount: 0.14, cellM: 0.18 } }),
	rose: look('rose', { grain: { amount: 0.04, cellM: 0.25 } }),
	navy: look('navy'),
	mint: look('mint'),
	mustard: look('mustard'),
	charcoal: look('charcoal'),
	white: look('white'),
	glass: look('glass', { finish: 'gloss' }),
	steel: look('charcoal', { edge: false })
} as const;

type Level = 1 | 2 | 3;

function th26(level: Level): LabScene {
	const b = new Builder();
	const detailed = level >= 2;

	// Hosts and guests as raw bodies.
	let pink = solid('pink-cube', L.rose, box(-5.0, 2.2, -2.5, 4.7, 1.3, 8.5));
	if (detailed) pink = carveVolume(pink, box(-4.65, 1.85, -2.15, 4.35, 8.05, 9.0));
	let mint = solid('mint-body', L.mint, box(2.4, 6.6, -2.2, 1.8, 0, 9.0));
	const plinth = solid('plinth', L.concrete, box(-5.0, 2.2, -2.5, 4.7, 0, 1.3), box(1.0, 3.2, -3.5, 2.0, 0, 1.3));
	mint = carveVolume(mint, ...plinth.boxes);

	// Penetration 1: navy slab bites 1.2 m into the pink cube's +x side, then 0.8 m into mint's -x side.
	const navyRaw = solid('navy-slab', L.navy, box(0, 2.2, -3.5, 2.0, 1.3, 11.4));
	const intoPink = insertVolume(pink, navyRaw, { face: '+x', depthM: 1.2 });
	const intoMint = insertVolume(mint, intoPink.guest, { face: '-x', depthM: 0.8 });
	pink = intoPink.host;
	mint = intoMint.host;
	let navy = intoMint.guest;

	// Penetration 2: yellow roof box sinks 0.6 m below the deck inside a shadow-gap well.
	const deck = detailed ? 8.05 : 8.5;
	const yellowRaw = solid('yellow-box', L.mustard, box(-3.6, -1.1, 0.6, 3.0, 0, 2.6));
	const sunk = insertVolume(pink, yellowRaw, {
		face: '+z',
		depthM: 0.6,
		planeM: deck,
		clearanceM: detailed ? 0.14 : 0
	});
	pink = sunk.host;
	let yellow = sunk.guest;

	if (detailed) {
		navy = carveVolume(navy, box(1.3, 2.9, -3.2, 1.7, 11.0, 12));
		mint = carveVolume(mint, box(3.5, 6.3, -1.9, 1.5, 8.65, 10));
		const top = boundsOf(yellow.boxes)[5];
		yellow = carveVolume(yellow, box(-3.36, -1.34, 0.84, 2.76, top - 0.3, top + 1));
	}
	if (level >= 3) {
		pink = carveVolume(pink, box(-1.5, 1.1, -2.6, -2.05, 2.2, 6.5));
		navy = carveVolume(navy, box(0.9, 1.5, -0.3, 0.8, 8.05, 10.3));
		mint = carveVolume(mint, box(4.6, 5.9, -2.3, -1.7, 2.8, 5.5), box(4.3, 6.1, -2.3, -0.9, 6.1, 8.1));
		yellow = carveVolume(yellow, box(-3.2, -1.5, 0.5, 0.9, 9.25, 9.6));
	}

	for (const s of [plinth, pink, navy, mint, yellow]) emitWeldedSolid(b, s);
	stair(b, level);
	if (level >= 3) details(b);

	const titles = {
		1: 'th-26 · PEN M3 v1 — insert() blockout',
		2: 'th-26 · PEN M3 v2 — trays, sunk well, wedge stair',
		3: 'th-26 · PEN M3 v3 — full detailing'
	};
	return { id: `pen-m3-v${level}`, title: titles[level], drawables: b.parts, camera: CAMERA, focus: b.bounds(1.5) };
}

/** Straight run along +x to a landing in front of the mint door. */
function stair(b: Builder, level: Level) {
	const [x0, x1, xEnd, y0, y1, rise] = [2.3, 5.4, 6.8, -4.6, -3.5, 2.8];
	if (level === 1) {
		b.steps([x0, y0, 0], [1, 0], x1 - x0, rise, y1 - y0, 12, L.mustard, 0.35, true);
		b.box(x1, xEnd, y0, -2.2, 0, rise, L.mustard);
		return;
	}
	const wedge: Vec2[] = [[x0, 0], [xEnd, 0], [xEnd, rise], [x1, rise]];
	b.extrude(wedge, [0, y1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], y1 - y0, L.mustard);
	b.box(x1, xEnd, y1, -2.2, 0, rise, L.mustard);
	b.steps([x0, y0, 0], [1, 0], x1 - x0, rise, y1 - y0, 12, L.mustard, 0.12);
	if (level < 3) return;
	const ry = y0 + 0.06;
	const tread = (x1 - x0) / 12;
	const h = 0.95;
	const path: Vec3[] = [[x0 + 0.05, ry, rise / 12 + h], [x1, ry, rise + h], [xEnd - 0.06, ry, rise + h], [xEnd - 0.06, -2.25, rise + h]];
	b.tube(path, 0.03, L.steel, 8);
	for (let i = 0; i < 12; i++) {
		const x = x0 + (i + 0.5) * tread;
		const z = ((i + 1) * rise) / 12;
		b.rod([x, ry, z], [x, ry, z + h + (0.5 * rise) / 12], 0.014, L.steel, 6);
	}
	for (let x = x1 + 0.3; x < xEnd - 0.1; x += 0.35) b.rod([x, ry, rise], [x, ry, rise + h], 0.014, L.steel, 6);
	for (let y = ry + 0.35; y < -2.25; y += 0.35) b.rod([xEnd - 0.06, y, rise], [xEnd - 0.06, y, rise + h], 0.014, L.steel, 6);
}

/** Openings fill-ins: window grid, portholes, dark backs, arch spandrels. */
function details(b: Builder) {
	// Studio window: glass at the recess back, white frame and 4×5 mullions in front of it.
	const [wx0, wx1, wz0, wz1] = [-1.5, 1.1, 2.2, 6.5];
	b.box(wx0, wx1, -2.1, -2.05, wz0, wz1, L.glass);
	b.rod([wx0 + 0.25, -2.11, wz0 + 0.15], [wx1 - 0.3, -2.11, wz1 - 0.4], 0.02, L.steel, 6);
	for (let c = 0; c <= 4; c++) {
		const x = wx0 + ((wx1 - wx0) * c) / 4;
		const t = c === 0 || c === 4 ? 0.1 : 0.06;
		b.box(Math.max(wx0, x - t / 2), Math.min(wx1, x + t / 2), -2.2, -2.1, wz0, wz1, L.white);
	}
	for (let r = 0; r <= 5; r++) {
		const z = wz0 + ((wz1 - wz0) * r) / 5;
		const t = r === 0 || r === 5 ? 0.1 : 0.06;
		b.box(wx0, wx1, -2.2, -2.1, Math.max(wz0, z - t / 2), Math.min(wz1, z + t / 2), L.white);
	}
	// Portholes: three on the navy -x strip, three on its -y face.
	for (const z of [3.1, 5.6, 8.1]) {
		porthole(b, [1.0, -3.0, z], [-1, 0, 0]);
		porthole(b, [2.1, -3.5, z], [0, -1, 0]);
	}
	// Dark backs of the carved openings.
	b.box(1.47, 1.5, -0.3, 0.8, 8.05, 10.3, L.charcoal);
	b.box(-3.2, -1.5, 0.87, 0.9, 9.25, 9.6, L.charcoal);
	b.box(4.6, 5.9, -1.72, -1.7, 2.8, 5.5, L.charcoal);
	// Arch: mint spandrels fill the top corners of the carved door.
	const [cx, cz, r] = [5.25, 4.85, 0.65];
	const quarter = (from: number, to: number) => arc(r, 8, from, to).map(([u, v]): Vec2 => [cx + u, cz + v]);
	const left: Vec2[] = [[cx - r, cz + r], ...quarter(Math.PI, Math.PI / 2)];
	const right: Vec2[] = [[cx + r, cz + r], ...quarter(Math.PI / 2, 0)];
	for (const p of [left, right]) b.extrude(p, [0, -1.7, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], 0.5, L.mint);
}

function porthole(b: Builder, c: Vec3, normal: Vec3) {
	const at = (d: number): Vec3 => [c[0] + normal[0] * d, c[1] + normal[1] * d, c[2] + normal[2] * d];
	b.disc(at(0.03), normal, 0.28, 0.06, L.white);
	b.disc(at(0.065), normal, 0.2, 0.02, L.charcoal);
}

// ---------------------------------------------------------------- v4 ------------------------

const calm = { grain: { amount: 0.02, cellM: 0.08 } } as const;
const L4 = {
	...L,
	concrete: look('concrete', { grain: { amount: 0.14, cellM: 0.1 } }),
	rose: look('rose', calm),
	navy: look('navy', calm),
	mint: look('mint', calm),
	mustard: look('mustard', calm),
	dark: look('charcoal', { edge: false })
} as const;

/** v4: wide studio grid, lined sink pocket, gentler flush wedge stair, calm plaster. */
function th26v4(): LabScene {
	const b = new Builder();
	const deck = 8.05;
	let pink = solid('pink-cube', L4.rose, box(-5.0, 2.2, -2.5, 4.7, 1.3, 8.5));
	pink = carveVolume(pink, box(-4.65, 1.85, -2.15, 4.35, deck, 9.0));
	let mint = solid('mint-body', L4.mint, box(2.4, 6.6, -2.2, 1.8, 0, 9.0));
	const plinth = solid('plinth', L4.concrete, box(-5.0, 2.2, -2.5, 4.7, 0, 1.3), box(1.0, 3.2, -3.5, 2.0, 0, 1.3));
	mint = carveVolume(mint, ...plinth.boxes);

	const navyRaw = solid('navy-slab', L4.navy, box(0, 2.2, -3.5, 2.0, 1.3, 11.4));
	const intoPink = insertVolume(pink, navyRaw, { face: '+x', depthM: 1.2 });
	const intoMint = insertVolume(mint, intoPink.guest, { face: '-x', depthM: 0.8 });
	pink = intoPink.host;
	mint = intoMint.host;
	let navy = intoMint.guest;

	const gap = 0.22;
	const yellowRaw = solid('yellow-box', L4.mustard, box(-3.6, -1.1, 0.6, 3.0, 0, 2.6));
	const sunk = insertVolume(pink, yellowRaw, { face: '+z', depthM: 0.6, planeM: deck, clearanceM: gap, mode: 'sink' });
	pink = sunk.host;
	let yellow = sunk.guest;
	const yb = boundsOf(yellow.boxes);
	const pocket: Box3 = [yb[0] - gap, yb[1] + gap, yb[2] - gap, yb[3] + gap, yb[4] - gap, deck];

	// Studio window: 3.4 m wide, 0.6 m deep, 0.4 m pink pier before the navy slab.
	pink = carveVolume(pink, box(-2.8, 0.6, -2.6, -1.9, 2.0, 6.7));
	navy = carveVolume(navy, box(1.3, 2.9, -3.2, 1.7, 11.0, 12), box(0.9, 1.5, -0.3, 0.8, deck, 10.3));
	mint = carveVolume(
		mint,
		box(3.5, 6.3, -1.9, 1.5, 8.65, 10),
		box(5.0, 6.2, -2.3, -1.7, 2.8, 5.5),
		box(4.3, 6.1, -2.3, -0.9, 6.1, 8.1)
	);
	yellow = carveVolume(yellow, box(-3.36, -1.34, 0.84, 2.76, yb[5] - 0.3, yb[5] + 1), box(-3.35, -1.35, 0.5, 0.9, 9.05, 9.45));

	for (const s of [plinth, pink, navy, mint, yellow]) emitWeldedSolid(b, s);
	detailsV4(b, pocket, yb[5] - 0.3);
	wedgeStair(b, { ...v4Stair, x0: 1.7, xLanding: 4.9, xEnd: 6.7 }, L4.mustard, L.steel);
	return {
		id: 'pen-m3-v4',
		title: 'th-26 · PEN M3 v4 — wide studio grid, lined sink pocket, flush wedge stair',
		drawables: b.parts,
		camera: CAMERA,
		focus: b.bounds(1.5)
	};
}

function detailsV4(b: Builder, pocket: Box3, yellowTray: number) {
	studioGrid(
		b,
		{ x0: -2.8, x1: 0.6, z0: 2.0, z1: 6.7, yFace: -2.5, depth: 0.6 },
		{ frame: L.white, glass: hullGlass, back: L4.dark, stair: look('steel', { edge: false }), rail: L.white }
	);
	pocketLiner(b, pocket, shadowLiner);
	for (const z of [3.1, 5.6, 8.1]) {
		porthole(b, [1.0, -3.0, z], [-1, 0, 0]);
		porthole(b, [2.1, -3.5, z], [0, -1, 0]);
	}
	b.box(1.47, 1.5, -0.3, 0.8, 8.05, 10.3, L4.dark);
	b.box(-3.35, -1.35, 0.87, 0.9, 9.05, 9.45, L4.dark);
	b.box(-3.36, -1.34, 0.84, 2.76, yellowTray, yellowTray + 0.02, L4.dark);
	b.box(1.3, 2.9, -3.2, 1.7, 11.0, 11.02, L4.dark);
	b.box(5.0, 6.2, -1.72, -1.7, 2.8, 5.5, L4.dark);
	b.box(4.3, 6.1, -0.92, -0.9, 6.1, 8.1, L4.dark);
	b.box(4.3, 6.1, -2.2, -0.9, 8.08, 8.1, shadowLiner);
	b.box(4.3, 4.32, -2.2, -0.9, 6.1, 8.1, shadowLiner);
	const [cx, cz, r] = [5.6, 4.9, 0.6];
	const quarter = (from: number, to: number) => arc(r, 8, from, to).map(([u, v]): Vec2 => [cx + u, cz + v]);
	const left: Vec2[] = [[cx - r, cz + r], ...quarter(Math.PI, Math.PI / 2)];
	const right: Vec2[] = [[cx + r, cz + r], ...quarter(Math.PI / 2, 0)];
	for (const p of [left, right]) b.extrude(p, [0, -1.7, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], 0.5, L4.mint);
}

export const penScenes: Readonly<Record<string, () => LabScene>> = {
	'pen-m3-v1': () => th26(1),
	'pen-m3-v2': () => th26(2),
	'pen-m3-v3': () => th26(3),
	'pen-m3-v4': th26v4
};
