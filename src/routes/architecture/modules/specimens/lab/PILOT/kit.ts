import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, cross, look, sub, type Builder, type LabCamera, type Look } from '../../../lab/kit';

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

function isEmptyBox(b: Box3): boolean {
	return b[1] - b[0] <= 1e-6 || b[3] - b[2] <= 1e-6 || b[5] - b[4] <= 1e-6;
}

function intersectBox(a: Box3, b: Box3): Box3 {
	return [
		Math.max(a[0], b[0]),
		Math.min(a[1], b[1]),
		Math.max(a[2], b[2]),
		Math.min(a[3], b[3]),
		Math.max(a[4], b[4]),
		Math.min(a[5], b[5])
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
function subtractBox(a: Box3, cut: Box3): Box3[] {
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

function translateSolid(solid: Solid, axis: number, d: number): Solid {
	return {
		...solid,
		boxes: solid.boxes.map((b) => withAxis(b, axis, lo(b, axis) + d, hi(b, axis) + d))
	};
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

function carveBoxFor(
	g: Box3,
	hb: Box3,
	ax: number,
	sign: 1 | -1,
	gap: number,
	mode: InsertMode
): Box3 {
	let c = [...g] as [number, number, number, number, number, number];
	for (let a = 0; a < 3; a++) {
		c[2 * a] -= gap;
		c[2 * a + 1] += gap;
	}
	// Open to the outside: no gap on the outward end, which runs past the host face.
	if (sign > 0) c[2 * ax + 1] = Math.max(hi(g, ax), hi(hb, ax));
	else c[2 * ax] = Math.min(lo(g, ax), lo(hb, ax));
	if (mode === 'pierce')
		c = [...withAxis(c, ax, Math.min(c[2 * ax], lo(hb, ax)), Math.max(c[2 * ax + 1], hi(hb, ax)))];
	return c;
}

/** Emits the union of a solid's boxes as one boundary-only mesh. Every box corner becomes a grid
 * line on all faces, so coplanar pieces share vertices and leave no seams or T-junctions. */
export function emitWeldedSolid(b: Builder, solid: Solid, crease = 0.6): Builder {
	const boxes = solid.boxes
		.map((x) => x.map(snap) as unknown as Box3)
		.filter((x) => !isEmptyBox(x));
	if (!boxes.length) return b;
	const grid = [0, 1, 2].map((a) =>
		[...new Set(boxes.flatMap((x) => [lo(x, a), hi(x, a)]))].sort((p, q) => p - q)
	);
	const n = grid.map((g) => g.length - 1);
	const cell = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
	const filled = new Uint8Array(n[0] * n[1] * n[2]);
	for (const x of boxes) {
		const r = [0, 1, 2].map((a) => [grid[a].indexOf(lo(x, a)), grid[a].indexOf(hi(x, a))]);
		for (let k = r[2][0]; k < r[2][1]; k++)
			for (let j = r[1][0]; j < r[1][1]; j++)
				for (let i = r[0][0]; i < r[0][1]; i++) filled[cell(i, j, k)] = 1;
	}
	const solidAt = (c: number[]) =>
		c.every((v, a) => v >= 0 && v < n[a]) && filled[cell(c[0], c[1], c[2])] === 1;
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

export const box = (
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number
): Box3 => [x0, x1, y0, y1, z0, z1];
export const solid = (id: string, look: Look, ...boxes: Box3[]): Solid => ({ id, look, boxes });

export const PILOT_CAMERA: LabCamera = { bearing: -0.68, elevation: 0.45, fill: 0.88, zoom: 1.0 };

const calm = { grain: { amount: 0.02, cellM: 0.08 } } as const;
export const PILOT_LOOKS = {
	charcoal: look('charcoal'),
	white: look('white'),
	steel: look('charcoal', { edge: false }),
	concrete: look('concrete', { grain: { amount: 0.14, cellM: 0.1 } }),
	rose: look('rose', calm),
	navy: look('navy', calm),
	mint: look('mint', calm),
	mustard: look('mustard', calm),
	dark: look('charcoal', { edge: false })
} as const;

/** Collects triangles for one hand-built mesh; every face is wound to its outward normal. */
class MeshAcc {
	readonly positions: number[] = [];
	readonly indices: number[] = [];

	/** Fan-triangulates a star-shaped polygon from its first vertex. */
	polygon(points: readonly Vec3[], normal: Vec3) {
		const base = this.positions.length / 3;
		for (const p of points) this.positions.push(p[0], p[1], p[2]);
		for (let i = 1; i < points.length - 1; i++) {
			const [a, b, c] = [points[0], points[i], points[i + 1]];
			const n = cross(sub(b, a), sub(c, a));
			const d = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2];
			if (Math.abs(d) < 1e-9) continue;
			if (d > 0) this.indices.push(base, base + i, base + i + 1);
			else this.indices.push(base, base + i + 1, base + i);
		}
	}

	emit(b: Builder, l: Look) {
		if (this.indices.length)
			b.add({ kind: 'mesh', positions: this.positions, indices: this.indices }, l);
	}
}

export type WedgeStair = Readonly<{
	/** Foot of the flight. */
	x0: number;
	/** Where the flight meets the landing. */
	xLanding: number;
	/** Far end of the landing. */
	xEnd: number;
	/** Outer edge of flight and landing. */
	yOuter: number;
	/** Inner edge of the flight (the slab front). */
	yFlight: number;
	/** Facade the landing docks to. */
	yFace: number;
	rise: number;
	count: number;
}>;

/** Smooth wedge stair: one welded mesh whose sawtooth sides carry no tread seams, a solid
 * landing block, and a thin charcoal rail with one baluster per tread. */
export function wedgeStair(b: Builder, s: WedgeStair, body: Look, rail: Look) {
	const { x0, xLanding: xl, yOuter: y0, yFlight: y1, rise, count } = s;
	const t = (xl - x0) / count;
	const r = rise / count;
	const mesh = new MeshAcc();
	for (const [y, ny] of [
		[y0, -1],
		[y1, 1]
	] as const) {
		const pts: Vec3[] = [
			[xl, y, 0],
			[x0, y, 0]
		];
		for (let i = 0; i < count; i++)
			pts.push([x0 + i * t, y, (i + 1) * r], [x0 + (i + 1) * t, y, (i + 1) * r]);
		mesh.polygon(pts, [0, ny, 0]);
	}
	for (let i = 0; i < count; i++) {
		const [xa, xb] = [x0 + i * t, x0 + (i + 1) * t];
		const [za, zb] = [i * r, (i + 1) * r];
		mesh.polygon(
			[
				[xa, y0, zb],
				[xb, y0, zb],
				[xb, y1, zb],
				[xa, y1, zb]
			],
			[0, 0, 1]
		);
		mesh.polygon(
			[
				[xa, y0, za],
				[xa, y1, za],
				[xa, y1, zb],
				[xa, y0, zb]
			],
			[-1, 0, 0]
		);
	}
	mesh.emit(b, body);
	b.box(xl, s.xEnd, y0, s.yFace, 0, rise, body);

	const h = 0.95;
	const ry = y0 + 0.06;
	const rx = s.xEnd - 0.06;
	const lineZ = (x: number) => r + h + ((x - x0) / (xl - x0)) * (rise - r);
	b.tube(
		[
			[x0 + t / 2, ry, lineZ(x0 + t / 2)],
			[xl, ry, rise + h],
			[rx, ry, rise + h],
			[rx, s.yFace - 0.08, rise + h]
		],
		0.03,
		rail
	);
	for (let i = 0; i < count; i++) {
		const x = x0 + (i + 0.5) * t;
		b.rod([x, ry, (i + 1) * r], [x, ry, lineZ(x)], 0.016, rail, 6);
	}
	for (let x = xl + 0.3; x < rx - 0.05; x += 0.3)
		b.rod([x, ry, rise], [x, ry, rise + h], 0.016, rail, 6);
	for (let y = ry + 0.3; y < s.yFace - 0.1; y += 0.3)
		b.rod([rx, y, rise], [rx, y, rise + h], 0.016, rail, 6);
}

export type StudioGrid = Readonly<{
	x0: number;
	x1: number;
	z0: number;
	z1: number;
	yFace: number;
	depth: number;
}>;

export type StudioLooks = Readonly<{
	frame: Look;
	glass: Look;
	back: Look;
	stair: Look;
	rail: Look;
}>;

/** Recessed 4×5 studio window on a −y face: dark back wall, an inner stair seen through thin
 * glass, and crisp white mullions set 0.15 m behind the face. */
export function studioGrid(b: Builder, w: StudioGrid, l: StudioLooks) {
	const { x0, x1, z0, z1, yFace } = w;
	const yBack = yFace + w.depth;
	b.box(x0, x1, yBack - 0.02, yBack, z0, z1, l.back);
	const [run, rise, count] = [(x1 - x0) * 0.72, (z1 - z0) * 0.6, 10];
	const sx = x0 + 0.2;
	const sy = yBack - 0.14;
	b.steps([sx, sy, z0], [1, 0], run, rise, 0.1, count, l.stair, 0.14);
	const h = 0.9;
	const ry = sy - 0.02;
	b.tube(
		[
			[sx + 0.1, ry, z0 + rise / count + h],
			[sx + run, ry, z0 + rise + h]
		],
		0.025,
		l.rail,
		8
	);
	for (let i = 1; i < count; i += 2) {
		const x = sx + (i + 0.5) * (run / count);
		const zs = z0 + ((i + 1) * rise) / count;
		b.rod([x, ry, zs], [x, ry, zs + h], 0.014, l.rail, 6);
	}
	b.box(x0, x1, yFace + 0.28, yFace + 0.3, z0, z1, l.glass);
	const [yf0, yf1] = [yFace + 0.15, yFace + 0.25];
	for (let c = 0; c <= 4; c++) {
		const t = c === 0 || c === 4 ? 0.1 : 0.06;
		const x = Math.min(x1 - t / 2, Math.max(x0 + t / 2, x0 + ((x1 - x0) * c) / 4));
		b.box(x - t / 2, x + t / 2, yf0, yf1, z0, z1, l.frame);
	}
	for (let r = 0; r <= 5; r++) {
		const t = r === 0 || r === 5 ? 0.1 : 0.06;
		const z = Math.min(z1 - t / 2, Math.max(z0 + t / 2, z0 + ((z1 - z0) * r) / 5));
		b.box(x0, x1, yf0 + 0.005, yf1 - 0.005, z - t / 2, z + t / 2, l.frame);
	}
}

/** Shades a carved roof pocket: a thin translucent dark liner on its floor and four walls, so
 * the gap around a sunk body reads as a shadowed recess, not a seam. */
export function pocketLiner(b: Builder, p: Box3, l: Look, t = 0.02) {
	const [x0, x1, y0, y1, z0, z1] = p;
	b.box(x0, x1, y0, y1, z0, z0 + t, l);
	b.box(x0, x0 + t, y0, y1, z0, z1, l);
	b.box(x1 - t, x1, y0, y1, z0, z1, l);
	b.box(x0 + t, x1 - t, y0, y0 + t, z0, z1, l);
	b.box(x0 + t, x1 - t, y1 - t, y1, z0, z1, l);
}

export const shadowLiner = look('charcoal', { opacity: '--alpha-glass', edge: false });
export const hullGlass = look('glass', { finish: 'glass', opacity: '--alpha-hull', edge: false });

/** Draws a raised rim and inset dark disc on a façade. */
export function porthole(
	b: Builder,
	center: Vec3,
	normal: Vec3,
	radius: number,
	innerRadius: number
) {
	const at = (depth: number): Vec3 => [
		center[0] + normal[0] * depth,
		center[1] + normal[1] * depth,
		center[2] + normal[2] * depth
	];
	b.disc(at(0.03), normal, radius, 0.06, PILOT_LOOKS.white);
	b.disc(at(0.065), normal, innerRadius, 0.02, PILOT_LOOKS.charcoal);
}

/** Fills the top corners of a rectangular recess with a semicircular arch. */
export function archedDoor(b: Builder, center: Vec3, radius: number, depth: number, wall: Look) {
	const [cx, yBack, cz] = center;
	const quarter = (from: number, to: number) =>
		arc(radius, 8, from, to).map(([u, v]): Vec2 => [cx + u, cz + v]);
	const left: Vec2[] = [[cx - radius, cz + radius], ...quarter(Math.PI, Math.PI / 2)];
	const right: Vec2[] = [[cx + radius, cz + radius], ...quarter(Math.PI / 2, 0)];
	for (const profile of [left, right])
		b.extrude(profile, [0, yBack, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], depth, wall);
}
