import type { Vec3 } from '$lib/core/geometry';
import { arc, Builder, look, type LabCamera, type LabScene, type Look } from '../../../lab/kit';

/** PEN mechanism 1 — overlap with priority. Bodies may claim the same space; a priority rule
 * decides who owns every contested region. Voids (bodies without a look) are claims too: they
 * carve whatever ranks below them, so windows, roof trays and loggias use the same engine. */

/** Axis-aligned box as [x0, x1, y0, y1, z0, z1]. */
export type Aabb = readonly [number, number, number, number, number, number];

export type Body = Readonly<{
	id: string;
	role: string;
	/** Fallback order when the rule says nothing about two bodies; higher wins. */
	priority: number;
	box: Aabb;
	/** Missing look = void claim: wins its region and emits nothing. */
	look?: Look;
}>;

export type Piece = Readonly<{ body: Body; box: Aabb }>;

/** Lines like `tower > cube` or `plinth < *`; `*` matches every other role. */
export type PriorityRule = readonly string[];

export type Resolution = Readonly<{ kind: 'cells'; cellM: number }> | Readonly<{ kind: 'exact' }>;

export type Resolved = Readonly<{ pieces: Piece[]; ranked: Body[]; contested: number }>;

const EPS = 1e-6;

/** Resolves overlapping claims: every region belongs to its highest-ranked claimant. */
export function resolveOverlapByPriority(
	bodies: readonly Body[],
	rule: PriorityRule,
	resolution: Resolution
): Resolved {
	const ranked = rankBodies(bodies, rule);
	return resolution.kind === 'cells' ? resolveCells(ranked, resolution.cellM) : resolveExact(ranked);
}

/** Orders bodies so each one precedes every body the rule says it beats (topological, Kahn);
 * ties and cycles fall back to numeric priority, then input order. */
export function rankBodies(bodies: readonly Body[], rule: PriorityRule): Body[] {
	const pairs = rule.map(parseRuleLine);
	const fits = (pattern: string, role: string) => pattern === '*' || pattern === role;
	const beats = (a: Body, b: Body) =>
		a.role !== b.role && pairs.some(([w, l]) => fits(w, a.role) && fits(l, b.role) && w !== l);
	const remaining = [...bodies];
	const ranked: Body[] = [];
	const byPriority = (a: Body, b: Body) => b.priority - a.priority;
	while (remaining.length) {
		const free = remaining.filter((b) => !remaining.some((a) => a !== b && beats(a, b)));
		const next = [...(free.length ? free : remaining)].sort(byPriority)[0];
		ranked.push(next);
		remaining.splice(remaining.indexOf(next), 1);
	}
	return ranked;
}

function parseRuleLine(line: string): [string, string] {
	const match = /^\s*(\S+)\s*([<>])\s*(\S+)\s*$/.exec(line);
	if (!match) throw new Error(`PEN: unreadable priority rule "${line}"`);
	return match[2] === '>' ? [match[1], match[3]] : [match[3], match[1]];
}

/* ---------- cell resolution: multi-claim occupancy grid + greedy box merge ---------- */

function resolveCells(ranked: Body[], cellM: number): Resolved {
	const grid = gridFor(ranked, cellM);
	const claims = new Map<number, number[]>();
	ranked.forEach((body, rank) => {
		const [i0, i1] = span(body.box[0], body.box[1], grid.origin[0], cellM, grid.n[0]);
		const [j0, j1] = span(body.box[2], body.box[3], grid.origin[1], cellM, grid.n[1]);
		const [k0, k1] = span(body.box[4], body.box[5], grid.origin[2], cellM, grid.n[2]);
		for (let k = k0; k < k1; k++)
			for (let j = j0; j < j1; j++)
				for (let i = i0; i < i1; i++) {
					const key = grid.index(i, j, k);
					const list = claims.get(key);
					if (list) list.push(rank);
					else claims.set(key, [rank]);
				}
	});
	const owner = new Int32Array(grid.size).fill(-1);
	let contested = 0;
	for (const [key, list] of claims) {
		owner[key] = Math.min(...list);
		if (list.length > 1) contested++;
	}
	return { pieces: mergeCells(owner, ranked, grid), ranked, contested };
}

type Grid = Readonly<{
	origin: Vec3;
	n: readonly [number, number, number];
	cellM: number;
	size: number;
	index: (i: number, j: number, k: number) => number;
}>;

function gridFor(bodies: readonly Body[], cellM: number): Grid {
	const lo = [0, 1, 2].map((a) => Math.floor(Math.min(...bodies.map((b) => b.box[a * 2])) / cellM));
	const hi = [0, 1, 2].map((a) => Math.ceil(Math.max(...bodies.map((b) => b.box[a * 2 + 1])) / cellM));
	const n = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] as const;
	return {
		origin: [lo[0] * cellM, lo[1] * cellM, lo[2] * cellM],
		n,
		cellM,
		size: n[0] * n[1] * n[2],
		index: (i, j, k) => i + n[0] * (j + n[1] * k)
	};
}

/** Cells whose centre lies inside [lo, hi). */
function span(lo: number, hi: number, origin: number, cellM: number, n: number): [number, number] {
	const from = Math.ceil((lo - origin) / cellM - 0.5 - EPS);
	const to = Math.ceil((hi - origin) / cellM - 0.5 - EPS);
	return [Math.max(0, from), Math.min(n, to)];
}

/** Greedy X, then Y, then Z growth of same-owner runs into boxes. */
function mergeCells(owner: Int32Array, ranked: Body[], grid: Grid): Piece[] {
	const [nx, ny, nz] = grid.n;
	const done = new Uint8Array(grid.size);
	const same = (i: number, j: number, k: number, o: number) =>
		!done[grid.index(i, j, k)] && owner[grid.index(i, j, k)] === o;
	const rowSame = (i0: number, i1: number, j: number, k: number, o: number) => {
		for (let i = i0; i < i1; i++) if (!same(i, j, k, o)) return false;
		return true;
	};
	const pieces: Piece[] = [];
	for (let k = 0; k < nz; k++)
		for (let j = 0; j < ny; j++)
			for (let i = 0; i < nx; i++) {
				const o = owner[grid.index(i, j, k)];
				if (o < 0 || done[grid.index(i, j, k)]) continue;
				let i1 = i + 1;
				while (i1 < nx && same(i1, j, k, o)) i1++;
				let j1 = j + 1;
				while (j1 < ny && rowSame(i, i1, j1, k, o)) j1++;
				let k1 = k + 1;
				const slabSame = (kk: number) => {
					for (let jj = j; jj < j1; jj++) if (!rowSame(i, i1, jj, kk, o)) return false;
					return true;
				};
				while (k1 < nz && slabSame(k1)) k1++;
				for (let kk = k; kk < k1; kk++)
					for (let jj = j; jj < j1; jj++) for (let ii = i; ii < i1; ii++) done[grid.index(ii, jj, kk)] = 1;
				if (!ranked[o].look) continue;
				const [ox, oy, oz] = grid.origin;
				const c = grid.cellM;
				pieces.push({
					body: ranked[o],
					box: [ox + i * c, ox + i1 * c, oy + j * c, oy + j1 * c, oz + k * c, oz + k1 * c]
				});
			}
	return pieces;
}

/* ---------- exact resolution: AABB difference against every higher-ranked claim ---------- */

function resolveExact(ranked: Body[]): Resolved {
	const pieces: Piece[] = [];
	let contested = 0;
	ranked.forEach((body, rank) => {
		let parts: Aabb[] = [body.box];
		for (const higher of ranked.slice(0, rank)) {
			if (overlaps(body.box, higher.box)) contested++;
			parts = parts.flatMap((part) => subtractBox(part, higher.box));
		}
		if (body.look) pieces.push(...mergeFaces(parts).map((box) => ({ body, box })));
	});
	return { pieces, ranked, contested };
}

const overlaps = (a: Aabb, b: Aabb) =>
	[0, 2, 4].every((i) => b[i] < a[i + 1] - EPS && b[i + 1] > a[i] + EPS);

/** a minus b as up to six non-overlapping boxes (x slabs, then y, then z). */
export function subtractBox(a: Aabb, b: Aabb): Aabb[] {
	if (!overlaps(a, b)) return [a];
	const out: Aabb[] = [];
	const cur = [...a] as [number, number, number, number, number, number];
	for (const axis of [0, 2, 4]) {
		if (b[axis] > cur[axis] + EPS) {
			const piece = [...cur] as typeof cur;
			piece[axis + 1] = b[axis];
			out.push(piece);
			cur[axis] = b[axis];
		}
		if (b[axis + 1] < cur[axis + 1] - EPS) {
			const piece = [...cur] as typeof cur;
			piece[axis] = b[axis + 1];
			out.push(piece);
			cur[axis + 1] = b[axis + 1];
		}
	}
	return out;
}

/** Joins boxes that share a full face, so residuals keep clean seams. */
function mergeFaces(boxes: Aabb[]): Aabb[] {
	const list = [...boxes];
	const near = (a: number, b: number) => Math.abs(a - b) < EPS;
	for (let merged = true; merged; ) {
		merged = false;
		outer: for (let p = 0; p < list.length; p++)
			for (let q = p + 1; q < list.length; q++)
				for (const axis of [0, 2, 4]) {
					const [a, b] = [list[p], list[q]];
					const others = [0, 2, 4].filter((o) => o !== axis);
					if (!others.every((o) => near(a[o], b[o]) && near(a[o + 1], b[o + 1]))) continue;
					if (!near(a[axis + 1], b[axis]) && !near(b[axis + 1], a[axis])) continue;
					const joined = [...a] as [number, number, number, number, number, number];
					joined[axis] = Math.min(a[axis], b[axis]);
					joined[axis + 1] = Math.max(a[axis + 1], b[axis + 1]);
					list.splice(q, 1);
					list[p] = joined;
					merged = true;
					break outer;
				}
	}
	return list;
}

/* ---------- th-26 applied ---------- */

const camera: LabCamera = { bearing: -Math.PI / 4, elevation: 0.5, fill: 0.88, zoom: 1.0 };

const concrete = look('concrete', { grain: { amount: 0.14, cellM: 0.18 } });
const rose = look('rose', { grain: { amount: 0.05, cellM: 0.3 } });
const navy = look('navy', { grain: { amount: 0.03, cellM: 0.3 } });
const mint = look('mint', { grain: { amount: 0.04, cellM: 0.3 } });
const mustard = look('mustard', { grain: { amount: 0.04, cellM: 0.3 } });
const charcoal = look('charcoal', { edge: false });
const white = look('white');
const glass = look('glass', { finish: 'glass', edge: false });

const solid = (id: string, role: string, priority: number, box: Aabb, l: Look): Body => ({
	id,
	role,
	priority,
	box,
	look: l
});
const cut = (id: string, role: string, box: Aabb): Body => ({ id, role, priority: 100, box });

/** Massing claims: overlaps are intended; the rule sorts them out. */
const th26Bodies: readonly Body[] = [
	solid('plinth-cube', 'plinth', 0, [-5.0, 2.5, -2.5, 5.0, 0, 1.4], concrete),
	solid('plinth-slab', 'plinth', 0, [1.2, 3.8, -3.8, 2.6, 0, 1.4], concrete),
	solid('pink-cube', 'cube', 20, [-5.0, 2.5, -2.5, 5.0, 1.4, 8.6], rose),
	solid('navy-slab', 'tower', 50, [1.2, 3.8, -3.8, 2.6, 1.4, 11.8], navy),
	solid('roof-box', 'roof-box', 40, [-3.6, -1.0, 0.8, 3.3, 7.7, 10.35], mustard),
	solid('mint-house', 'house', 30, [2.8, 5.6, -1.6, 3.2, 0, 9.2], mint),
	solid('stair-landing', 'landing', 15, [4.0, 5.6, -5.1, -1.6, 0, 3.2], mustard)
];

/** Void claims: roof trays, the studio window, doorways and the loggia. */
const th26Cuts: readonly Body[] = [
	cut('cube-deck', 'cube-void', [-4.65, 2.15, -2.15, 4.65, 8.15, 8.9]),
	cut('studio-window', 'cube-void', [-1.7, 1.0, -2.6, -2.12, 2.4, 6.7]),
	cut('slab-tray', 'tower-void', [1.52, 3.48, -3.48, 2.28, 11.35, 12.1]),
	cut('slab-door', 'tower-void', [1.1, 1.55, 0.0, 1.1, 8.15, 10.5]),
	cut('roof-box-tray', 'roof-box-void', [-3.3, -1.3, 1.1, 3.0, 10.05, 10.6]),
	cut('roof-box-slot', 'roof-box-void', [-3.0, -1.6, 0.7, 1.1, 9.0, 9.35]),
	cut('house-tray', 'house-void', [3.1, 5.3, -1.3, 2.9, 8.85, 9.5]),
	cut('house-door', 'house-void', [4.1, 5.3, -1.7, -1.2, 3.2, 5.2]),
	cut('house-loggia', 'house-void', [4.0, 5.4, -1.7, -0.6, 6.3, 8.3])
];

const th26Rule: PriorityRule = [
	'tower > cube',
	'tower > house',
	'roof-box > cube',
	'plinth < *',
	'cube-void > cube',
	'tower > cube-void',
	'roof-box > cube-void',
	'tower-void > tower',
	'roof-box-void > roof-box',
	'house-void > house',
	'tower > house-void'
];

function emit(b: Builder, resolved: Resolved) {
	for (const { body, box } of resolved.pieces) if (body.look) b.box(...box, body.look);
}

function stair(b: Builder) {
	b.steps([1.9, -5.1, 0], [1, 0], 2.1, 3.2, 1.29, 12, mustard, 0.35, true);
}

function railing(b: Builder) {
	const y = -5.04;
	const h = 0.95;
	const rail: Vec3[] = [
		[1.9, y, 3.2 / 12 + h],
		[4.0, y, 3.2 + h],
		[5.54, y, 3.2 + h],
		[5.54, -1.66, 3.2 + h]
	];
	b.tube(rail, 0.03, charcoal);
	for (let i = 0; i < 12; i += 1) {
		const x = 1.9 + (i + 0.5) * (2.1 / 12);
		const base = ((i + 1) * 3.2) / 12;
		const top = 3.2 / 12 + h + ((x - 1.9) / 2.1) * (3.2 - 3.2 / 12);
		b.rod([x, y, base], [x, y, top], 0.018, charcoal, 8);
	}
	for (let x = 4.3; x < 5.5; x += 0.3) b.rod([x, y, 3.2], [x, y, 3.2 + h], 0.018, charcoal, 8);
	for (let yy = -4.75; yy < -1.7; yy += 0.3) b.rod([5.54, yy, 3.2], [5.54, yy, 3.2 + h], 0.018, charcoal, 8);
}

function porthole(b: Builder, c: Vec3, normal: Vec3) {
	b.disc(c, normal, 0.34, 0.06, white);
	b.disc(c, normal, 0.26, 0.1, charcoal);
}

function studioWindow(b: Builder) {
	const [x0, x1, z0, z1] = [-1.7, 1.0, 2.4, 6.7];
	b.box(x0, x1, -2.135, -2.105, z0, z1, charcoal);
	b.rod([-1.5, -2.15, 2.5], [0.8, -2.15, 5.6], 0.02, look('metal', { edge: false }), 8);
	b.box(x0 + 0.01, x1 - 0.01, -2.2, -2.17, z0 + 0.01, z1 - 0.01, glass);
	const bar = 0.035;
	for (let i = 0; i <= 4; i++) {
		const x = Math.min(x1 - bar - 0.005, Math.max(x0 + bar + 0.005, x0 + (i * (x1 - x0)) / 4));
		b.box(x - bar, x + bar, -2.26, -2.16, z0 + 0.005, z1 - 0.005, white);
	}
	for (let j = 0; j <= 5; j++) {
		const z = Math.min(z1 - bar - 0.005, Math.max(z0 + bar + 0.005, z0 + (j * (z1 - z0)) / 5));
		b.box(x0 + 0.005, x1 - 0.005, -2.255, -2.165, z - bar, z + bar, white);
	}
}

function details(b: Builder) {
	studioWindow(b);
	for (const z of [3.2, 5.8, 8.4]) {
		porthole(b, [1.2, -3.15, z], [-1, 0, 0]);
		porthole(b, [2.5, -3.8, z], [0, -1, 0]);
	}
	// Dark backs inside the carved openings.
	b.box(1.54, 1.57, 0.0, 1.1, 8.15, 10.5, charcoal);
	b.box(-3.0, -1.6, 1.09, 1.12, 9.0, 9.35, charcoal);
	b.box(4.1, 5.3, -1.21, -1.18, 3.2, 5.2, charcoal);
	// Arch head above the door: dark half disc, a hair proud of the mint face.
	b.extrude(arc(0.6, 16), [4.7, -1.625, 5.2], [-1, 0, 0], [0, 0, 1], [0, 1, 0], 0.05, charcoal);
	railing(b);
}

function scene(id: string, title: string, resolution: Resolution, withCuts: boolean, withDetails: boolean) {
	const b = new Builder();
	const resolved = resolveOverlapByPriority(
		withCuts ? [...th26Bodies, ...th26Cuts] : th26Bodies,
		th26Rule,
		resolution
	);
	emit(b, resolved);
	stair(b);
	if (withDetails) details(b);
	const scene: LabScene = {
		id,
		title: `${title} · ${resolved.contested} contested ${resolution.kind === 'cells' ? 'cells' : 'pairs'}`,
		drawables: b.parts,
		camera,
		focus: b.bounds(0.6)
	};
	return scene;
}

/* ---------- v4: round-2 target massing, welded bodies, recessed roof pocket ---------- */

const cameraV4: LabCamera = { bearing: -0.68, elevation: 0.45, fill: 0.88, zoom: 1.0 };
const dark = look('charcoal', { edge: false });

/** Round-2 th-26 massing. Navy penetrates pink by 1.2 m and protrudes 1.0 m; mint sits
 * 0.8 m behind navy and shows 3.4 m to the right; the roof box sinks 0.6 m into a pocket. */
const v4Bodies: readonly Body[] = [
	solid('plinth-cube', 'plinth', 0, [-5.0, 2.2, -2.5, 4.7, 0, 1.3], concrete),
	solid('plinth-slab', 'plinth', 0, [1.0, 3.2, -3.5, 2.0, 0, 1.3], concrete),
	solid('pink-cube', 'cube', 20, [-5.0, 2.2, -2.5, 4.7, 1.3, 8.5], rose),
	solid('navy-slab', 'tower', 50, [1.0, 3.2, -3.5, 2.0, 1.3, 11.4], navy),
	solid('roof-box', 'roof-box', 40, [-3.6, -1.1, 0.6, 3.0, 7.45, 10.05], mustard),
	solid('mint-house', 'house', 30, [2.4, 6.6, -2.2, 1.8, 0, 9.0], mint)
];

const v4Cuts: readonly Body[] = [
	cut('cube-deck', 'cube-void', [-4.65, 1.85, -2.15, 4.35, 8.05, 8.9]),
	cut('studio-window', 'cube-void', [-1.9, 0.7, -2.6, -2.05, 2.2, 6.5]),
	// Local well around the sunken roof box: 0.14 m reveal, floor 0.55 m under the deck.
	cut('roof-box-pocket', 'roof-box-pocket', [-3.74, -0.96, 0.46, 3.14, 7.5, 8.9]),
	cut('slab-tray', 'tower-void', [1.3, 2.9, -3.2, 1.7, 11.0, 11.6]),
	cut('slab-door', 'tower-void', [0.9, 1.4, -0.3, 0.8, 8.05, 10.3]),
	cut('roof-box-tray', 'roof-box-void', [-3.36, -1.34, 0.84, 2.76, 9.75, 10.2]),
	cut('roof-box-slot', 'roof-box-void', [-3.0, -1.7, 0.5, 0.9, 9.25, 9.6]),
	cut('house-tray', 'house-void', [2.7, 6.3, -1.9, 1.5, 8.65, 9.2]),
	cut('house-door', 'house-void', [4.6, 5.9, -2.3, -1.9, 2.8, 4.85]),
	cut('house-loggia', 'house-void', [4.3, 6.1, -2.3, -0.9, 6.1, 8.1])
];

const v4Rule: PriorityRule = [
	...th26Rule,
	'roof-box-pocket > cube',
	'roof-box > roof-box-pocket',
	'tower > roof-box-pocket'
];

/** Collects triangles for one hand-built mesh; every face is wound to its outward normal. */
export class MeshAcc {
	readonly positions: number[] = [];
	readonly indices: number[] = [];

	/** Fan-triangulates a star-shaped polygon from its first vertex. */
	polygon(points: readonly Vec3[], normal: Vec3) {
		const base = this.positions.length / 3;
		for (const p of points) this.positions.push(p[0], p[1], p[2]);
		for (let i = 1; i < points.length - 1; i++) {
			const [a, b, c] = [points[0], points[i], points[i + 1]];
			const n = crossV(subV(b, a), subV(c, a));
			const d = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2];
			if (Math.abs(d) < 1e-9) continue;
			if (d > 0) this.indices.push(base, base + i, base + i + 1);
			else this.indices.push(base, base + i + 1, base + i);
		}
	}

	emit(b: Builder, l: Look) {
		if (this.indices.length) b.add({ kind: 'mesh', positions: this.positions, indices: this.indices }, l);
	}
}

const subV = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossV = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** Welds one body's residual boxes: a conforming grid over all piece coordinates, emitting only
 * cell faces whose neighbour the same body does not own. Shared seams vanish, and coplanar
 * quads share vertices, so the crease stroke draws only true outline edges. */
export function weldBoxes(b: Builder, boxes: readonly Aabb[], l: Look) {
	const axes = [0, 1, 2].map((a) =>
		[...new Set(boxes.flatMap((x) => [x[a * 2], x[a * 2 + 1]]).map((v) => Math.round(v * 1e5) / 1e5))].sort(
			(p, q) => p - q
		)
	);
	const n = axes.map((c) => c.length - 1);
	const occ = new Uint8Array(n[0] * n[1] * n[2]);
	const at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
	for (let k = 0; k < n[2]; k++)
		for (let j = 0; j < n[1]; j++)
			for (let i = 0; i < n[0]; i++) {
				const c = [i, j, k].map((v, a) => (axes[a][v] + axes[a][v + 1]) / 2);
				occ[at(i, j, k)] = boxes.some((x) => [0, 1, 2].every((a) => c[a] > x[a * 2] && c[a] < x[a * 2 + 1]))
					? 1
					: 0;
			}
	const filled = (i: number, j: number, k: number) =>
		i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2] && occ[at(i, j, k)] === 1;
	const mesh = new MeshAcc();
	for (let k = 0; k < n[2]; k++)
		for (let j = 0; j < n[1]; j++)
			for (let i = 0; i < n[0]; i++) {
				if (!occ[at(i, j, k)]) continue;
				const cell = [i, j, k];
				for (const a of [0, 1, 2])
					for (const s of [-1, 1]) {
						const nb = [...cell];
						nb[a] += s;
						if (filled(nb[0], nb[1], nb[2])) continue;
						const [u, v] = [0, 1, 2].filter((x) => x !== a);
						const plane = axes[a][cell[a] + (s > 0 ? 1 : 0)];
						const corner = (du: number, dv: number): Vec3 => {
							const p = [0, 0, 0] as [number, number, number];
							p[a] = plane;
							p[u] = axes[u][cell[u] + du];
							p[v] = axes[v][cell[v] + dv];
							return p;
						};
						const normal = [0, 0, 0] as [number, number, number];
						normal[a] = s;
						mesh.polygon([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], normal);
					}
			}
	mesh.emit(b, l);
}

/** Emits each role as one welded mesh instead of loose residual boxes. */
function emitWelded(b: Builder, resolved: Resolved) {
	const groups = new Map<string, { look: Look; boxes: Aabb[] }>();
	for (const { body, box } of resolved.pieces) {
		if (!body.look) continue;
		const g = groups.get(body.role) ?? { look: body.look, boxes: [] };
		g.boxes.push(box);
		groups.set(body.role, g);
	}
	for (const { look: l, boxes } of groups.values()) weldBoxes(b, boxes, l);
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
		for (let i = 0; i < count; i++) pts.push([x0 + i * t, y, (i + 1) * r], [x0 + (i + 1) * t, y, (i + 1) * r]);
		mesh.polygon(pts, [0, ny, 0]);
	}
	for (let i = 0; i < count; i++) {
		const [xa, xb] = [x0 + i * t, x0 + (i + 1) * t];
		const [za, zb] = [i * r, (i + 1) * r];
		mesh.polygon([[xa, y0, zb], [xb, y0, zb], [xb, y1, zb], [xa, y1, zb]], [0, 0, 1]);
		mesh.polygon([[xa, y0, za], [xa, y1, za], [xa, y1, zb], [xa, y0, zb]], [-1, 0, 0]);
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
	for (let x = xl + 0.3; x < rx - 0.05; x += 0.3) b.rod([x, ry, rise], [x, ry, rise + h], 0.016, rail, 6);
	for (let y = ry + 0.3; y < s.yFace - 0.1; y += 0.3) b.rod([rx, y, rise], [rx, y, rise + h], 0.016, rail, 6);
}

export const v4Stair: WedgeStair = {
	x0: 2.3,
	xLanding: 4.4,
	xEnd: 6.8,
	yOuter: -4.6,
	yFlight: -3.5,
	yFace: -2.2,
	rise: 2.8,
	count: 12
};

function detailsV4(b: Builder) {
	const [x0, x1, z0, z1] = [-1.9, 0.7, 2.2, 6.5];
	b.box(x0, x1, -2.06, -2.04, z0, z1, dark);
	b.rod([x0 + 0.25, -2.075, z0 + 0.3], [x1 - 0.35, -2.075, z1 - 1.5], 0.025, charcoal, 8);
	b.box(x0, x1, -2.12, -2.09, z0, z1, glass);
	const bar = 0.04;
	for (let i = 0; i <= 4; i++) {
		const x = Math.min(x1 - bar, Math.max(x0 + bar, x0 + (i * (x1 - x0)) / 4));
		b.box(x - bar, x + bar, -2.2, -2.12, z0, z1, white);
	}
	for (let j = 0; j <= 5; j++) {
		const z = Math.min(z1 - bar, Math.max(z0 + bar, z0 + (j * (z1 - z0)) / 5));
		b.box(x0, x1, -2.195, -2.125, z - bar, z + bar, white);
	}
	for (const z of [3.1, 5.6, 8.1]) {
		for (const [c, nrm] of [
			[[1.0, -3.0, z], [-1, 0, 0]],
			[[2.1, -3.5, z], [0, -1, 0]]
		] as [Vec3, Vec3][]) {
			b.disc(c, nrm, 0.36, 0.06, white, 24);
			b.disc(c, nrm, 0.28, 0.1, dark, 24);
		}
	}
	// Dark backs and tray floors inside carved voids.
	b.box(1.38, 1.41, -0.3, 0.8, 8.05, 10.3, dark);
	b.box(-3.0, -1.7, 0.88, 0.91, 9.25, 9.6, dark);
	b.box(4.6, 5.9, -1.92, -1.89, 2.8, 4.85, dark);
	b.box(1.3, 2.9, -3.2, 1.7, 11.0, 11.02, dark);
	b.box(-3.36, -1.34, 0.84, 2.76, 9.75, 9.77, dark);
	b.extrude(arc(0.65, 16), [5.25, -2.225, 4.85], [-1, 0, 0], [0, 0, 1], [0, 1, 0], 0.04, dark);
	wedgeStair(b, v4Stair, mustard, charcoal);
}

function sceneV4(): LabScene {
	const b = new Builder();
	const resolved = resolveOverlapByPriority([...v4Bodies, ...v4Cuts], v4Rule, { kind: 'exact' });
	emitWelded(b, resolved);
	detailsV4(b);
	return {
		id: 'pen-m1-v4',
		title: `PEN M1 v4 — welded priority bodies, roof-box pocket claim, wedge stair · ${resolved.contested} contested pairs`,
		drawables: b.parts,
		camera: cameraV4,
		focus: b.bounds(0.6)
	};
}

/* ---------- v5: wide studio grid, lined roof pocket, gentler wedge stair, calm plaster ---------- */

const calm = { grain: { amount: 0.02, cellM: 0.08 } } as const;
const v5 = {
	concrete: look('concrete', { grain: { amount: 0.14, cellM: 0.1 } }),
	rose: look('rose', calm),
	navy: look('navy', calm),
	mint: look('mint', calm),
	mustard: look('mustard', calm)
} as const;

export type StudioGrid = Readonly<{ x0: number; x1: number; z0: number; z1: number; yFace: number; depth: number }>;

export type StudioLooks = Readonly<{ frame: Look; glass: Look; back: Look; stair: Look; rail: Look }>;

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
	b.tube([[sx + 0.1, ry, z0 + rise / count + h], [sx + run, ry, z0 + rise + h]], 0.025, l.rail, 8);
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
export function pocketLiner(b: Builder, p: Aabb, l: Look, t = 0.02) {
	const [x0, x1, y0, y1, z0, z1] = p;
	b.box(x0, x1, y0, y1, z0, z0 + t, l);
	b.box(x0, x0 + t, y0, y1, z0, z1, l);
	b.box(x1 - t, x1, y0, y1, z0, z1, l);
	b.box(x0 + t, x1 - t, y0, y0 + t, z0, z1, l);
	b.box(x0 + t, x1 - t, y1 - t, y1, z0, z1, l);
}

export const shadowLiner = look('charcoal', { opacity: '--alpha-glass', edge: false });
export const hullGlass = look('glass', { finish: 'glass', opacity: '--alpha-hull', edge: false });

/** Deck 8.05; the roof box sinks 0.65 m to 7.4 inside a 0.24 m clearance pocket. */
const v5Pocket: Aabb = [-3.84, -0.86, 0.36, 3.24, 7.4, 8.05];

const v5Bodies: readonly Body[] = [
	solid('plinth-cube', 'plinth', 0, [-5.0, 2.2, -2.5, 4.7, 0, 1.3], v5.concrete),
	solid('plinth-slab', 'plinth', 0, [1.0, 3.2, -3.5, 2.0, 0, 1.3], v5.concrete),
	solid('pink-cube', 'cube', 20, [-5.0, 2.2, -2.5, 4.7, 1.3, 8.5], v5.rose),
	solid('navy-slab', 'tower', 50, [1.0, 3.2, -3.5, 2.0, 1.3, 11.4], v5.navy),
	solid('roof-box', 'roof-box', 40, [-3.6, -1.1, 0.6, 3.0, 7.4, 10.0], v5.mustard),
	solid('mint-house', 'house', 30, [2.4, 6.6, -2.2, 1.8, 0, 9.0], v5.mint)
];

const v5Cuts: readonly Body[] = [
	cut('cube-deck', 'cube-void', [-4.65, 1.85, -2.15, 4.35, 8.05, 8.9]),
	cut('studio-window', 'cube-void', [-2.8, 0.6, -2.6, -1.9, 2.0, 6.7]),
	cut('roof-box-pocket', 'roof-box-pocket', [-3.84, -0.86, 0.36, 3.24, 7.4, 8.9]),
	cut('slab-tray', 'tower-void', [1.3, 2.9, -3.2, 1.7, 11.0, 11.6]),
	cut('slab-door', 'tower-void', [0.9, 1.4, -0.3, 0.8, 8.05, 10.3]),
	cut('roof-box-tray', 'roof-box-void', [-3.36, -1.34, 0.84, 2.76, 9.7, 10.2]),
	cut('roof-box-slot', 'roof-box-void', [-3.35, -1.35, 0.5, 0.9, 9.0, 9.4]),
	cut('house-tray', 'house-void', [2.7, 6.3, -1.9, 1.5, 8.65, 9.2]),
	cut('house-door', 'house-void', [5.0, 6.2, -2.3, -1.7, 2.8, 4.9]),
	cut('house-loggia', 'house-void', [4.3, 6.1, -2.3, -0.9, 6.1, 8.1])
];

export const v5Stair: WedgeStair = { ...v4Stair, x0: 1.7, xLanding: 4.8, xEnd: 6.7 };

function detailsV5(b: Builder) {
	studioGrid(
		b,
		{ x0: -2.8, x1: 0.6, z0: 2.0, z1: 6.7, yFace: -2.5, depth: 0.6 },
		{ frame: white, glass: hullGlass, back: charcoal, stair: look('steel', { edge: false }), rail: white }
	);
	pocketLiner(b, v5Pocket, shadowLiner);
	for (const z of [3.1, 5.6, 8.1]) {
		for (const [c, nrm] of [
			[[1.0, -3.0, z], [-1, 0, 0]],
			[[2.1, -3.5, z], [0, -1, 0]]
		] as [Vec3, Vec3][]) {
			b.disc(c, nrm, 0.36, 0.06, white, 24);
			b.disc(c, nrm, 0.28, 0.1, dark, 24);
		}
	}
	b.box(1.38, 1.41, -0.3, 0.8, 8.05, 10.3, dark);
	b.box(-3.35, -1.35, 0.88, 0.9, 9.0, 9.4, dark);
	b.box(5.0, 6.2, -1.72, -1.7, 2.8, 4.9, dark);
	b.box(4.3, 6.1, -0.92, -0.9, 6.1, 8.1, dark);
	b.box(4.3, 6.1, -2.2, -0.9, 8.08, 8.1, shadowLiner);
	b.box(1.3, 2.9, -3.2, 1.7, 11.0, 11.02, dark);
	b.box(-3.36, -1.34, 0.84, 2.76, 9.7, 9.72, dark);
	b.extrude(arc(0.6, 16), [5.6, -2.225, 4.9], [-1, 0, 0], [0, 0, 1], [0, 1, 0], 0.04, dark);
	wedgeStair(b, v5Stair, v5.mustard, charcoal);
}

function sceneV5(): LabScene {
	const b = new Builder();
	const resolved = resolveOverlapByPriority([...v5Bodies, ...v5Cuts], v4Rule, { kind: 'exact' });
	emitWelded(b, resolved);
	detailsV5(b);
	return {
		id: 'pen-m1-v5',
		title: `PEN M1 v5 — lined roof-box pocket claim, wide studio grid, gentler wedge stair · ${resolved.contested} contested pairs`,
		drawables: b.parts,
		camera: cameraV4,
		focus: b.bounds(0.6)
	};
}

export const penScenes: Readonly<Record<string, () => LabScene>> = {
	'pen-m1-v1': () =>
		scene(
			'pen-m1-v1',
			'PEN M1 v1 — whole-cell (2.5 m) multi-occupancy, highest priority owns the cell',
			{ kind: 'cells', cellM: 2.5 },
			true,
			false
		),
	'pen-m1-v2': () =>
		scene(
			'pen-m1-v2',
			'PEN M1 v2 — ¼-cell (0.625 m) multi-claim grid, priority clipping + greedy box merge',
			{ kind: 'cells', cellM: 0.625 },
			true,
			false
		),
	'pen-m1-v3': () =>
		scene(
			'pen-m1-v3',
			'PEN M1 v3 — exact priority-clipped AABB bodies + th-26 detailing',
			{ kind: 'exact' },
			true,
			true
		),
	'pen-m1-v4': sceneV4,
	'pen-m1-v5': sceneV5
};
