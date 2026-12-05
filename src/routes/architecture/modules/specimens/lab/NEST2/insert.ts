import type { Shape } from '../../../../../../lib/core/object';
import type { Drawable } from '../../../../../../lib/scene/surface';

/** Insertion as an operation (ported from the PEN lab). `insertVolume` pushes a guest body through
 * one named host face by a depth and carves the exact seam out of the host with 3D box
 * difference. `carveVolume` is the same difference without a guest. `emitWeldedSolid` draws a
 * solid as one boundary-only mesh on its compressed coordinate grid. */

/** Axis-aligned box as [x0, x1, y0, y1, z0, z1]. */
export type Box3 = readonly [number, number, number, number, number, number];

export type Face = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

export type Token = `--${string}`;

/** How a solid is drawn: an opaque matte body or translucent acrylic. */
export type SolidLook = Readonly<{
	color: Token;
	finish?: 'matte' | 'glass';
	opacity?: `--alpha-${string}`;
	stroke?: Drawable['stroke'];
}>;

/** A body as a list of axis-aligned boxes (overlaps allowed; emission uses their union). */
export type Solid = Readonly<{ id: string; boxes: readonly Box3[]; look: SolidLook }>;

export type InsertMode = 'recess' | 'pierce' | 'sink';

export type InsertSpec = Readonly<{
	/** Host face the guest enters through. */
	face: Face;
	/** How far the guest's leading end reaches inside the face plane. */
	depthM: number;
	/** Shadow gap carved around the guest on its side walls. */
	clearanceM?: number;
	/** sink: guest stays, host is carved open to the outside (default).
	 * pierce: the carve runs through the whole host along the face axis.
	 * recess: guest is a void; only the pocket remains. */
	mode?: InsertMode;
	/** Face plane override. */
	planeM?: number;
}>;

export type InsertResult = Readonly<{ host: Solid; guest: Solid; seamBox: Box3 }>;

const Q = 1e4;
const snap = (v: number) => Math.round(v * Q) / Q;
const AXIS = { x: 0, y: 1, z: 2 } as const;

export function faceAxis(face: Face): [axis: 0 | 1 | 2, sign: 1 | -1] {
	return [AXIS[face[1] as 'x' | 'y' | 'z'], face[0] === '+' ? 1 : -1];
}

export const lo = (b: Box3, a: number) => b[2 * a];
export const hi = (b: Box3, a: number) => b[2 * a + 1];

export function withAxis(b: Box3, a: number, min: number, max: number): Box3 {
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
		Math.max(a[0], b[0]),
		Math.min(a[1], b[1]),
		Math.max(a[2], b[2]),
		Math.min(a[3], b[3]),
		Math.max(a[4], b[4]),
		Math.min(a[5], b[5])
	];
}

export function expandBox(b: Box3, m: number): Box3 {
	return [b[0] - m, b[1] + m, b[2] - m, b[3] + m, b[4] - m, b[5] + m];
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

/** Keeps only the parts of the solid inside the clip box. */
export function clipVolume(solid: Solid, clip: Box3): Solid {
	return {
		...solid,
		boxes: solid.boxes.map((b) => intersectBox(b, clip)).filter((b) => !isEmptyBox(b))
	};
}

export function translateSolid(solid: Solid, axis: number, d: number): Solid {
	return {
		...solid,
		boxes: solid.boxes.map((b) => withAxis(b, axis, lo(b, axis) + d, hi(b, axis) + d))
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
		if (a === ax) continue;
		c[2 * a] -= gap;
		c[2 * a + 1] += gap;
	}
	if (sign > 0) {
		c[2 * ax] -= gap;
		c[2 * ax + 1] = Math.max(hi(g, ax), hi(hb, ax));
	} else {
		c[2 * ax + 1] += gap;
		c[2 * ax] = Math.min(lo(g, ax), lo(hb, ax));
	}
	if (mode === 'pierce')
		c = [
			...withAxis(c, ax, Math.min(c[2 * ax], lo(hb, ax)), Math.max(c[2 * ax + 1], hi(hb, ax)))
		] as typeof c;
	return c;
}

/** Inserts the guest through a host face: snaps it to `depthM` behind the face plane, then
 * carves the guest (plus clearance on its walls) out of the host. */
export function insertVolume(host: Solid, guest: Solid, spec: InsertSpec): InsertResult {
	const { face, depthM, clearanceM = 0, mode = 'sink' } = spec;
	const [ax, sign] = faceAxis(face);
	const hb = boundsOf(host.boxes);
	const plane = spec.planeM ?? (sign > 0 ? hi(hb, ax) : lo(hb, ax));
	const gb = boundsOf(guest.boxes);
	const lead = sign > 0 ? lo(gb, ax) : hi(gb, ax);
	const placed = translateSolid(guest, ax, snap(plane - sign * depthM - lead));
	const cuts = placed.boxes.map((g) => carveBoxFor(g, hb, ax, sign, clearanceM, mode));
	const seamBox = intersectBox(boundsOf(placed.boxes), hb);
	return {
		host: carveVolume(host, ...cuts),
		guest: mode === 'recess' ? { ...placed, boxes: [] } : placed,
		seamBox
	};
}

/** The short form the NEST2 arms use: `insert(guest, host, depth, face, { clearanceM, mode })`. */
export function insert(
	guest: Solid,
	host: Solid,
	depthM: number,
	face: Face,
	options: Readonly<{ clearanceM?: number; mode?: InsertMode; planeM?: number }> = {}
): InsertResult {
	return insertVolume(host, guest, { face, depthM, ...options });
}

/** The union of a solid's boxes as one boundary-only mesh. Every box corner becomes a grid line
 * on all faces, so coplanar pieces share vertices and leave no seams or T-junctions. */
export function weldedMesh(boxes: readonly Box3[]): Shape | undefined {
	const clean = boxes
		.map((x) => x.map(snap) as unknown as Box3)
		.filter((x) => !isEmptyBox(x));
	if (!clean.length) return undefined;
	const grid = [0, 1, 2].map((a) =>
		[...new Set(clean.flatMap((x) => [lo(x, a), hi(x, a)]))].sort((p, q) => p - q)
	);
	const n = grid.map((g) => g.length - 1);
	const cell = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
	const filled = new Uint8Array(n[0] * n[1] * n[2]);
	for (const x of clean) {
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
	return { kind: 'mesh', positions, indices };
}

/** Edges where two faces meet at an angle, or the mesh ends: the outline of a welded solid. */
export function featureEdges(positions: readonly number[], indices: readonly number[]): number[] {
	const normal = (t: number) => {
		const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((i) => [
			positions[3 * i],
			positions[3 * i + 1],
			positions[3 * i + 2]
		]);
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const nx = u[1] * v[2] - u[2] * v[1];
		const ny = u[2] * v[0] - u[0] * v[2];
		const nz = u[0] * v[1] - u[1] * v[0];
		const l = Math.hypot(nx, ny, nz) || 1;
		return `${Math.round(nx / l)},${Math.round(ny / l)},${Math.round(nz / l)}`;
	};
	const edges = new Map<string, { a: number; b: number; normals: Set<string>; count: number }>();
	for (let t = 0; t < indices.length; t += 3) {
		const nKey = normal(t);
		for (let e = 0; e < 3; e++) {
			const a = indices[t + e];
			const b = indices[t + ((e + 1) % 3)];
			const key = a < b ? `${a}-${b}` : `${b}-${a}`;
			const entry = edges.get(key) ?? { a, b, normals: new Set<string>(), count: 0 };
			entry.normals.add(nKey);
			entry.count++;
			edges.set(key, entry);
		}
	}
	const out: number[] = [];
	for (const { a, b, normals, count } of edges.values()) {
		if (normals.size < 2 && count > 1) continue;
		out.push(
			positions[3 * a],
			positions[3 * a + 1],
			positions[3 * a + 2],
			positions[3 * b],
			positions[3 * b + 1],
			positions[3 * b + 2]
		);
	}
	return out;
}

/** Draws the union of a solid's boxes as one welded mesh drawable (or nothing when empty).
 * Acrylic solids carry their outline as explicit strokes; matte ones crease on the stage. */
export function emitWeldedSolid(solid: Solid): Drawable[] {
	const shape = weldedMesh(solid.boxes);
	if (!shape || shape.kind !== 'mesh') return [];
	const { color, finish = 'matte', opacity, stroke } = solid.look;
	const glass = finish === 'glass';
	return [
		{
			id: `nest2-${solid.id}`,
			shape,
			color,
			finish,
			...(opacity && { opacity }),
			...(stroke && { stroke }),
			...(glass
				? { strokeSegments: featureEdges(shape.positions, shape.indices) }
				: { creaseAngleRad: 0.6 })
		} as Drawable
	];
}

export const box3 = (
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number
): Box3 => [x0, x1, y0, y1, z0, z1];

export const solid = (id: string, look: SolidLook, ...boxes: Box3[]): Solid => ({
	id,
	look,
	boxes
});
