import type { Vec2, Vec3 } from '$lib/core/geometry';
import { roundRect, type Builder, type Look } from '../../../lab/kit';
import { boundsOf, carveVolume, emitWeldedSolid, insertVolume, type Box3, type Face, type InsertMode, type Solid } from './pen-insert';

export type { Box3, Face, InsertMode } from './pen-insert';

/** AIR: place (slot) and body are separate. A slot is a grid range; the body inside it is free to
 * shrink or overhang (fill, setback), move and turn (offset, yaw, tilt), penetrate other bodies
 * (insertInto, carve) and float, with its vertical gap bridged by supports and its horizontal gaps
 * by bridges. `emit` returns the resolved body bounds so details attach to exact coordinates. */

export type Triple = readonly [number, number, number];
/** Cell-edge indices: x from ix0 to ix1 (exclusive cells), same for y and z. */
export type SlotRange = readonly [ix0: number, ix1: number, iy0: number, iy1: number, iz0: number, iz1: number];
export type SlotGrid = Readonly<{ cellM: Triple; origin?: Triple }>;

export type BodyKind = 'box' | 'cylinder' | 'frustum' | 'frame' | 'roundBox' | 'sphere' | 'polygon';
export type SupportKind = 'none' | 'auto' | 'stilts' | 'columns' | 'lattice' | 'pier';
export type BridgeKind = 'bridge' | 'tube' | 'stair' | 'escalator' | 'truss' | 'pipe';

export type InsertInto = Readonly<{ hostId: string; face: Face; depthM: number; clearanceM?: number; mode?: InsertMode; planeM?: number }>;

export type BodySpec = Readonly<{
	id: string;
	look: Look;
	kind?: BodyKind;
	slot?: SlotRange;
	slotBox?: Box3;
	/** frustum: top radius / bottom radius (default 0.6). */
	topRadiusScale?: number;
	segments?: number;
	/** roundBox corner radius in metres (default 0.25 · min(w, d)). */
	cornerRadius?: number;
	frameLevels?: number;
	frameBeamM?: number;
	/** polygon footprint, CCW, in body units: −0.5..0.5 spans the resolved width and depth. */
	polygon?: readonly Vec2[];
	/** Scale of the body in its slot; x and y about the slot centre, z from the slot floor up. */
	fill?: number | Triple;
	/** Per-face inset in metres; negative grows the body past the slot. */
	setback?: Partial<Record<Face, number>>;
	offset?: Triple;
	yawRad?: number;
	/** Top-face shift [dx, dy] in metres (inclined slabs, shells, A-legs). */
	tilt?: readonly [number, number];
	/** Axis-aligned boxes only on the host side get carved; any guest is positioned. */
	insertInto?: readonly InsertInto[];
	carveBoxes?: readonly Box3[];
	carveSlots?: readonly SlotRange[];
	support?: SupportKind;
	supportLook?: Look;
	supportCount?: number;
	supportRadiusM?: number;
}>;

export type BridgeStyle = Readonly<{
	kind?: BridgeKind;
	look: Look;
	railingLook?: Look;
	widthM?: number;
	heightM?: number;
	/** Port height as a fraction of each body's height (default 0 = floor). */
	zFrac?: number;
	zFrom?: number;
	zTo?: number;
}>;
export type BridgeSpec = BridgeStyle & Readonly<{ fromId: string; toId: string }>;

type Body = { spec: BodySpec; core: number[]; solid?: Solid; hidden: boolean };

export function slotBounds(grid: SlotGrid, r: SlotRange): Box3 {
	const o = grid.origin ?? [0, 0, 0];
	return r.map((v, i) => o[i >> 1] + v * grid.cellM[i >> 1]) as unknown as Box3;
}

export const slotCenter = (b: Box3): Vec3 => [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2];

/** Centre of a face; side faces at zFrac of the height. */
export function facePort(b: Box3, face: Face, zFrac = 0.5): Vec3 {
	const [cx, cy] = slotCenter(b);
	const z = b[4] + (b[5] - b[4]) * zFrac;
	const ports: Record<Face, Vec3> = {
		'+x': [b[1], cy, z], '-x': [b[0], cy, z], '+y': [cx, b[3], z], '-y': [cx, b[2], z], '+z': [cx, cy, b[5]], '-z': [cx, cy, b[4]]
	};
	return ports[face];
}

const FACE_SLOT: Record<Face, [index: number, sign: number]> = {
	'-x': [0, 1], '+x': [1, -1], '-y': [2, 1], '+y': [3, -1], '-z': [4, 1], '+z': [5, -1]
};

function resolveCore(s: BodySpec, grid: SlotGrid): number[] {
	const slot = s.slotBox ?? (s.slot ? slotBounds(grid, s.slot) : undefined);
	if (!slot) throw new Error(`AIR body ${s.id} has no slot`);
	const f = typeof s.fill === 'number' ? [s.fill, s.fill, s.fill] : (s.fill ?? [1, 1, 1]);
	const [cx, cy] = slotCenter(slot);
	const [hw, hd] = [((slot[1] - slot[0]) * f[0]) / 2, ((slot[3] - slot[2]) * f[1]) / 2];
	const c = [cx - hw, cx + hw, cy - hd, cy + hd, slot[4], slot[4] + (slot[5] - slot[4]) * f[2]];
	for (const [face, m] of Object.entries(s.setback ?? {}) as [Face, number][]) c[FACE_SLOT[face][0]] += FACE_SLOT[face][1] * m;
	const o = s.offset ?? [0, 0, 0];
	return c.map((v, i) => v + o[i >> 1]);
}

const isWelded = (s: BodySpec) => (s.kind ?? 'box') === 'box' && !s.yawRad && !s.tilt;

/** Local footprint (CCW, centred) for the prism kinds. */
function footprint(s: BodySpec, w: number, d: number): Vec2[] {
	const n = s.segments ?? 32;
	switch (s.kind ?? 'box') {
		case 'cylinder':
			return Array.from({ length: n }, (_, i): Vec2 => [(Math.cos((i / n) * Math.PI * 2) * w) / 2, (Math.sin((i / n) * Math.PI * 2) * d) / 2]);
		case 'roundBox':
			return roundRect(w, d, Math.min(s.cornerRadius ?? 0.25 * Math.min(w, d), Math.min(w, d) / 2 - 1e-3));
		case 'polygon':
			return (s.polygon ?? []).map(([x, y]): Vec2 => [x * w, y * d]);
		default:
			return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
	}
}

function place(c: number[], yaw: number, p: Vec2): Vec2 {
	const [cx, cy] = [(c[0] + c[1]) / 2, (c[2] + c[3]) / 2];
	const [cs, sn] = [Math.cos(yaw), Math.sin(yaw)];
	return [cx + p[0] * cs - p[1] * sn, cy + p[0] * sn + p[1] * cs];
}

function boundsOfBody(body: Body): Box3 {
	const { core: c, spec: s } = body;
	if (body.solid) return body.solid.boxes.length ? boundsOf(body.solid.boxes) : (c as unknown as Box3);
	const [t0, t1] = s.tilt ?? [0, 0];
	const pts = footprint({ ...s, kind: 'box' }, c[1] - c[0], c[3] - c[2]).flatMap((p) => {
		const [x, y] = place(c, s.yawRad ?? 0, p);
		return [[x, y], [x + t0, y + t1]];
	});
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);
	return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), c[4], c[5]];
}

/** Prism over a world footprint whose top ring is shifted by tilt. */
function skewPrism(b: Builder, poly: readonly Vec2[], z0: number, z1: number, tilt: readonly [number, number], look: Look) {
	const n = poly.length;
	const positions = [...poly.flatMap(([x, y]) => [x, y, z0]), ...poly.flatMap(([x, y]) => [x + tilt[0], y + tilt[1], z1])];
	const indices: number[] = [];
	for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
	for (let i = 0; i < n; i++) indices.push(i, (i + 1) % n, n + ((i + 1) % n), i, n + ((i + 1) % n), n + i);
	return b.add({ kind: 'mesh', positions, indices }, look);
}

function emitBody(b: Builder, body: Body) {
	const { core: c, spec: s } = body;
	if (body.hidden) return;
	if (body.solid) return void emitWeldedSolid(b, body.solid);
	const [w, d, h] = [c[1] - c[0], c[3] - c[2], c[5] - c[4]];
	const [cx, cy] = [(c[0] + c[1]) / 2, (c[2] + c[3]) / 2];
	const tilt = s.tilt ?? [0, 0];
	const kind = s.kind ?? 'box';
	if (kind === 'frustum') {
		const r = Math.min(w, d) / 2;
		return void b.cone([cx, cy, c[4]], [cx + tilt[0], cy + tilt[1], c[5]], r, r * (s.topRadiusScale ?? 0.6), s.look, s.segments ?? 32);
	}
	if (kind === 'frame') return void b.lattice(c[0], c[1], c[2], c[3], c[4], c[5], s.frameLevels ?? 2, s.frameBeamM ?? 0.2, s.look);
	if (kind === 'sphere') return void b.sphere([cx, cy, c[4] + h / 2], Math.min(w, d, h) / 2, s.look, s.segments ?? 16);
	skewPrism(b, footprint(s, w, d).map((p) => place(c, s.yawRad ?? 0, p)), c[4], c[5], tilt, s.look);
}

// ------------------------------------------------------------ supports and bridges --------

function emitSupports(b: Builder, body: Body, all: readonly Body[], groundZ: number) {
	const s = body.spec;
	const bb = boundsOfBody(body);
	const [w, d] = [bb[1] - bb[0], bb[3] - bb[2]];
	const kind = s.support === 'auto' ? (Math.min(w, d) < 3.5 ? 'pier' : 'columns') : s.support;
	if (!kind || kind === 'none' || body.hidden) return;
	const look = s.supportLook ?? s.look;
	const baseAt = (x: number, y: number) =>
		all.reduce((z, o) => {
			const ob = boundsOfBody(o);
			const under = o !== body && !o.hidden && x >= ob[0] && x <= ob[1] && y >= ob[2] && y <= ob[3] && ob[5] <= bb[4] + 1e-3;
			return under ? Math.max(z, ob[5]) : z;
		}, groundZ);
	const [cx, cy] = [(bb[0] + bb[1]) / 2, (bb[2] + bb[3]) / 2];
	if (kind === 'lattice') {
		const base = baseAt(cx, cy);
		const inset = 0.12 * Math.min(w, d);
		if (bb[4] - base > 0.05)
			b.lattice(bb[0] + inset, bb[1] - inset, bb[2] + inset, bb[3] - inset, base, bb[4], Math.max(1, Math.round((bb[4] - base) / 2.5)), s.supportRadiusM ?? 0.14, look);
		return;
	}
	const r = s.supportRadiusM ?? (kind === 'pier' ? 0.22 * Math.min(w, d) : kind === 'columns' ? 0.18 : 0.07);
	const legs = kind === 'pier' ? [[0, 0] as Vec2] : legLayout(s.supportCount ?? 4, body.core, Math.max(2 * r, 0.12 * Math.min(w, d)));
	for (const leg of legs) {
		const [x, y] = place(body.core, s.yawRad ?? 0, leg);
		const base = baseAt(x, y);
		if (bb[4] - base > 0.05) b.column(x, y, r, base, bb[4], look, kind === 'stilts' ? 10 : 20);
	}
}

/** Local leg positions: one centre leg, two ends of the long axis, or two rows along it. */
function legLayout(n: number, c: number[], inset: number): Vec2[] {
	const [hw, hd] = [(c[1] - c[0]) / 2 - inset, (c[3] - c[2]) / 2 - inset];
	if (n <= 1) return [[0, 0]];
	const long = hw >= hd;
	const k = n === 2 ? 2 : Math.ceil(n / 2);
	const along = Array.from({ length: k }, (_, i) => -1 + (2 * i) / (k - 1));
	const rows = n === 2 ? [0] : [-1, 1];
	return rows.flatMap((r) => along.map((a): Vec2 => (long ? [a * hw, r * hd] : [r * hw, a * hd])));
}

/** Facing ports of two boxes across their larger horizontal gap; undefined if they overlap. */
function gapPorts(a: Box3, c: Box3): [Vec3, Vec3, axis: number, gap: number, overlap: number] | undefined {
	const gaps = [0, 1].map((ax) => Math.max(c[2 * ax] - a[2 * ax + 1], a[2 * ax] - c[2 * ax + 1]));
	const ax = gaps[0] >= gaps[1] ? 0 : 1;
	if (gaps[ax] <= 0) return undefined;
	const o = 1 - ax;
	const [o0, o1] = [Math.max(a[2 * o], c[2 * o]), Math.min(a[2 * o + 1], c[2 * o + 1])];
	const mid = (box: Box3) => (o1 > o0 ? (o0 + o1) / 2 : (box[2 * o] + box[2 * o + 1]) / 2);
	const forward = c[2 * ax] >= a[2 * ax + 1];
	const port = (box: Box3, end: number): Vec3 => {
		const p = [0, 0, 0];
		p[ax] = box[2 * ax + end];
		p[o] = mid(box);
		return p as unknown as Vec3;
	};
	return [port(a, forward ? 1 : 0), port(c, forward ? 0 : 1), ax, gaps[ax], o1 - o0];
}

function slab(b: Builder, p: Vec3, q: Vec3, w: number, t: number, look: Look, lift = 0) {
	const [dx, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
	const lh = Math.hypot(dx, dy) || 1;
	const len = Math.hypot(dx, dy, dz);
	const profile: Vec2[] = [[-w / 2, -t], [w / 2, -t], [w / 2, 0], [-w / 2, 0]];
	return b.extrude(profile, [p[0], p[1], p[2] + lift], [-dy / lh, dx / lh, 0], [0, 0, 1], [dx / len, dy / len, dz / len], len, look);
}

function side(p: Vec3, q: Vec3, m: number, dz = 0): [Vec3, Vec3] {
	const lh = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
	const [nx, ny] = [(-(q[1] - p[1]) / lh) * m, ((q[0] - p[0]) / lh) * m];
	return [[p[0] + nx, p[1] + ny, p[2] + dz], [q[0] + nx, q[1] + ny, q[2] + dz]];
}

function emitBridge(b: Builder, s: BridgeStyle, p: Vec3, q: Vec3) {
	const kind = s.kind ?? 'bridge';
	const w = s.widthM ?? (kind === 'pipe' ? 0.5 : kind === 'tube' ? 2.4 : 1.8);
	const rail = s.railingLook ?? s.look;
	if (kind === 'pipe' || kind === 'tube') {
		const up = kind === 'tube' ? (s.heightM ?? w) / 2 : 0;
		return void b.rod([p[0], p[1], p[2] + up], [q[0], q[1], q[2] + up], w / 2, s.look);
	}
	if (kind === 'stair' && Math.abs(q[2] - p[2]) > 0.1) {
		const [lo, hi] = p[2] < q[2] ? [p, q] : [q, p];
		const run = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) || 1;
		const dir: Vec2 = [(hi[0] - lo[0]) / run, (hi[1] - lo[1]) / run];
		const rise = hi[2] - lo[2];
		b.steps([lo[0] + (dir[1] * w) / 2, lo[1] - (dir[0] * w) / 2, lo[2]], dir, run, rise, w, Math.max(3, Math.round(rise / 0.18)), s.look, 0.25);
		return;
	}
	slab(b, p, q, w, kind === 'escalator' ? 0.5 : 0.3, s.look);
	const h = s.heightM ?? (kind === 'truss' ? 2.2 : 1.0);
	for (const m of [-w / 2 + 0.05, w / 2 - 0.05]) {
		const [a, c] = side(p, q, m, h);
		b.beam(a, c, kind === 'truss' ? 0.16 : 0.06, rail);
		if (kind !== 'truss') continue;
		const [a0, c0] = side(p, q, m);
		const bays = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) / 2));
		const at = (u: Vec3, v: Vec3, t: number): Vec3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
		for (let i = 0; i <= bays; i++) {
			b.beam(at(a0, c0, i / bays), at(a, c, i / bays), 0.12, rail);
			if (i < bays) b.beam(at(a0, c0, (i + (i % 2)) / bays), at(a, c, (i + 1 - (i % 2)) / bays), 0.1, rail);
		}
	}
}

// ------------------------------------------------------------ assembly ---------------------

export class AirAssembly {
	readonly #specs: BodySpec[] = [];
	readonly #bridges: BridgeSpec[] = [];
	readonly #auto: [maxGapM: number, style: BridgeStyle][] = [];

	constructor(readonly grid: SlotGrid, readonly groundZ = 0) {}

	body(spec: BodySpec): this {
		this.#specs.push(spec);
		return this;
	}

	bridge(spec: BridgeSpec): this {
		this.#bridges.push(spec);
		return this;
	}

	/** Connects every pair with a clean horizontal gap 0.2..maxGapM, a side overlap wider than the
	 * connector and overlapping heights; ports sit on the higher of the two floors. */
	autoBridgeAdjacent(maxGapM: number, style: BridgeStyle): this {
		this.#auto.push([maxGapM, style]);
		return this;
	}

	/** Resolves slots → bodies, carves and inserts; no emission. */
	resolve(): Map<string, Box3> {
		return new Map(this.#resolve().map((x) => [x.spec.id, boundsOfBody(x)]));
	}

	emit(b: Builder): Map<string, Box3> {
		const bodies = this.#resolve();
		const byId = new Map(bodies.map((x) => [x.spec.id, x]));
		const bounds = new Map(bodies.map((x) => [x.spec.id, boundsOfBody(x)]));
		for (const x of bodies) emitBody(b, x);
		for (const x of bodies) emitSupports(b, x, bodies, this.groundZ);
		for (const s of this.#bridges) {
			const [a, c] = [byId.get(s.fromId), byId.get(s.toId)];
			const ports = a && c && gapPorts(bounds.get(s.fromId)!, bounds.get(s.toId)!);
			if (!ports) continue;
			const [ba, bc] = [bounds.get(s.fromId)!, bounds.get(s.toId)!];
			const f = s.zFrac ?? 0;
			const p: Vec3 = [ports[0][0], ports[0][1], s.zFrom ?? ba[4] + f * (ba[5] - ba[4])];
			const q: Vec3 = [ports[1][0], ports[1][1], s.zTo ?? bc[4] + f * (bc[5] - bc[4])];
			emitBridge(b, s, p, q);
		}
		for (const [maxGap, style] of this.#auto)
			for (let i = 0; i < bodies.length; i++)
				for (let j = i + 1; j < bodies.length; j++) {
					const [ba, bc] = [bounds.get(bodies[i].spec.id)!, bounds.get(bodies[j].spec.id)!];
					const ports = gapPorts(ba, bc);
					const zTop = Math.min(ba[5], bc[5]);
					const z = style.zFrom ?? Math.max(ba[4], bc[4]);
					if (!ports || ports[3] < 0.2 || ports[3] > maxGap || ports[4] < (style.widthM ?? 1.8) || z >= zTop || z < Math.max(ba[4], bc[4])) continue;
					emitBridge(b, style, [ports[0][0], ports[0][1], z], [ports[1][0], ports[1][1], z]);
				}
		return bounds;
	}

	#resolve(): Body[] {
		const bodies: Body[] = this.#specs.map((spec) => {
			const core = resolveCore(spec, this.grid);
			const cuts = [...(spec.carveBoxes ?? []), ...(spec.carveSlots ?? []).map((r) => slotBounds(this.grid, r))];
			const solid = isWelded(spec) ? carveVolume({ id: spec.id, look: spec.look, boxes: [core as unknown as Box3] }, ...cuts) : undefined;
			return { spec, core, solid, hidden: false };
		});
		const byId = new Map(bodies.map((x) => [x.spec.id, x]));
		for (const guest of bodies)
			for (const ins of guest.spec.insertInto ?? []) {
				const host = byId.get(ins.hostId);
				if (!host) throw new Error(`AIR insert: unknown host ${ins.hostId}`);
				const before = boundsOfBody(guest);
				const g: Solid = guest.solid ?? { id: guest.spec.id, look: guest.spec.look, boxes: [before] };
				const h: Solid = host.solid ?? { id: host.spec.id, look: host.spec.look, boxes: [boundsOfBody(host)] };
				const r = insertVolume(h, g, ins);
				if (host.solid) host.solid = r.host;
				const after = r.guest.boxes.length ? boundsOf(r.guest.boxes) : r.seamBox;
				const shift = [0, 1, 2].map((a) => after[2 * a] - before[2 * a]);
				guest.core = guest.core.map((v, i) => v + (r.guest.boxes.length ? shift[i >> 1] : 0));
				if (guest.solid) guest.solid = r.guest;
				guest.hidden = r.guest.boxes.length === 0;
			}
		return bodies;
	}
}
