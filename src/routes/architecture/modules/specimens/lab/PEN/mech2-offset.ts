import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, Builder, look, type LabCamera, type LabScene, type Look } from '../../../lab/kit';
import { wedgeStair } from './mech1-priority';

/** PEN mechanism 2 — sub-cell offset / inset depth (#186 lab, quick and dirty).
 *
 * Every body claims disjoint integer grid cells (GRID-7 stays intact for occupancy, ports and
 * supports). Its physical mass is the anchor box, grown per face, shifted by fractional cells
 * and pinned to a host face by a metric inset. No host is carved: overlaps stay overlaps, and
 * v2/v3 relieve them with a seam bias and rim clipping instead of CSG. */

type Axis = 0 | 1 | 2;
export type Face = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';
type Range = readonly [number, number];
type MBox = { min: [number, number, number]; max: [number, number, number] };

export type OffsetGrid = Readonly<{ cellSizeM: number; levelHeightM: number; datumZ: number }>;

/** Half-open integer cell ranges: x/y in cells, levels in storeys above the datum. */
export type GridCells = Readonly<{ x: Range; y: Range; levels: Range }>;

/** Pins one body face relative to a host face. `depthM`: the body's opposite face sits that far
 * inside the host face. `protrudeM`: the body's same face sits that far outside it. `deck`
 * measures a `+z` inset from the host's roof deck instead of its rim. */
export type Inset = Readonly<{
	into: string;
	face: Face;
	depthM?: number;
	protrudeM?: number;
	deck?: boolean;
}>;

export type Roof = Readonly<{ rimM: number; trayM: number; tray?: Look }>;

export type Opening = Readonly<{
	face: Face;
	u: Range;
	z: Range;
	depthM: number;
	shape?: 'rect' | 'arch';
	back?: Look;
}>;

export type GridAnchoredBody = Readonly<{
	id: string;
	look: Look;
	cells: GridCells;
	/** Fractions of a cell (x, y) and of a storey (z). */
	offsetCells?: Vec3;
	growM?: Partial<Record<Face, number>>;
	insets?: readonly Inset[];
	toGround?: boolean;
	/** A foundation: logical cells one level under the host anchor, mass under the host mass. */
	supportOf?: string;
	roof?: Roof;
	/** Deck-inset rule: the host's roof slab splits around this body's footprint plus a reveal,
	 * and the pocket floor drops below the deck. A slab split, not a 3D boolean. */
	roofPocket?: RoofPocket;
}>;

export type RoofPocket = Readonly<{ host: string; revealM: number; dropM: number }>;

export type Port = Readonly<{ span: Range; center: Vec3; normal: Vec3; plane: number }>;

export type EmitOptions = Readonly<{ seamBiasM: number; clipRims: boolean }>;

const EPS = 1e-4;
const axisOf = (f: Face): Axis => 'xyz'.indexOf(f[1]) as Axis;
const signOf = (f: Face) => (f[0] === '+' ? 1 : -1);
const uAxisOf = (f: Face): Axis => (axisOf(f) === 0 ? 1 : 0);
const FACES: readonly Face[] = ['-x', '+x', '-y', '+y', '-z', '+z'];
const copy = (b: MBox): MBox => ({ min: [...b.min], max: [...b.max] });
const overlaps = (a: Range, b: Range) => a[0] < b[1] - EPS && b[0] < a[1] - EPS;

type Resolved = { spec: GridAnchoredBody; cells: GridCells; box: MBox; order: number };

/** Resolves grid-anchored bodies into physical boxes and emits them without boolean geometry. */
export class OffsetAssembly {
	readonly bodies = new Map<string, Resolved>();
	readonly openings: { body: string; opening: Opening }[] = [];

	constructor(
		readonly grid: OffsetGrid,
		specs: readonly GridAnchoredBody[]
	) {
		specs.forEach((spec, order) => this.#resolve(spec, order));
		this.#assertDisjoint();
	}

	#resolve(spec: GridAnchoredBody, order: number) {
		const host = spec.supportOf ? this.get(spec.supportOf) : undefined;
		const cells: GridCells = host
			? {
					x: host.cells.x,
					y: host.cells.y,
					levels: [host.cells.levels[0] - 1, host.cells.levels[0]]
				}
			: spec.cells;
		const box = host
			? {
					min: [host.box.min[0], host.box.min[1], 0],
					max: [host.box.max[0], host.box.max[1], host.box.min[2]]
				}
			: this.#physical(spec, cells);
		this.bodies.set(spec.id, { spec, cells, box: box as MBox, order });
	}

	#physical(spec: GridAnchoredBody, cells: GridCells): MBox {
		const { cellSizeM: c, levelHeightM: h, datumZ } = this.grid;
		const box: MBox = {
			min: [cells.x[0] * c, cells.y[0] * c, datumZ + cells.levels[0] * h],
			max: [cells.x[1] * c, cells.y[1] * c, datumZ + cells.levels[1] * h]
		};
		for (const [face, g] of Object.entries(spec.growM ?? {}) as [Face, number][]) {
			if (signOf(face) > 0) box.max[axisOf(face)] += g;
			else box.min[axisOf(face)] -= g;
		}
		const [ox, oy, oz] = spec.offsetCells ?? [0, 0, 0];
		translate(box, 0, ox * c);
		translate(box, 1, oy * c);
		translate(box, 2, oz * h);
		for (const inset of spec.insets ?? []) this.#pin(box, inset);
		if (spec.toGround) box.min[2] = 0;
		return box;
	}

	#pin(box: MBox, { into, face, depthM, protrudeM, deck }: Inset) {
		const host = this.get(into);
		const a = axisOf(face);
		const s = signOf(face);
		let plane = s > 0 ? host.box.max[a] : host.box.min[a];
		if (deck && a === 2 && host.spec.roof) plane -= host.spec.roof.trayM;
		if (depthM !== undefined) {
			if (s > 0) translate(box, a, plane - depthM - box.min[a]);
			else translate(box, a, plane + depthM - box.max[a]);
		} else if (protrudeM !== undefined) {
			if (s > 0) translate(box, a, plane + protrudeM - box.max[a]);
			else translate(box, a, plane - protrudeM - box.min[a]);
		}
	}

	#assertDisjoint() {
		const list = [...this.bodies.values()];
		for (let i = 0; i < list.length; i++)
			for (let j = i + 1; j < list.length; j++) {
				const [p, q] = [list[i].cells, list[j].cells];
				if (overlaps(p.x, q.x) && overlaps(p.y, q.y) && overlaps(p.levels, q.levels))
					throw new Error(`GRID-7: ${list[i].spec.id} and ${list[j].spec.id} claim the same cell`);
			}
	}

	get(id: string): Resolved {
		const body = this.bodies.get(id);
		if (!body) throw new Error(`unknown body ${id}`);
		return body;
	}

	/** Physical extent of a body, for callers placing features against it. */
	box(id: string): MBox {
		return copy(this.get(id).box);
	}

	/** Port on a shifted facade: the widest stretch of `face` at height `z` that no other body
	 * covers, projected onto the physical face plane. */
	port(id: string, face: Face, z: number): Port {
		const { box } = this.get(id);
		const a = axisOf(face);
		const s = signOf(face);
		const u = uAxisOf(face);
		const plane = s > 0 ? box.max[a] : box.min[a];
		const probe = plane + s * 0.01;
		let free: Range[] = [[box.min[u], box.max[u]]];
		for (const other of this.bodies.values()) {
			if (other.spec.id === id) continue;
			const o = other.box;
			if (probe <= o.min[a] || probe >= o.max[a] || z <= o.min[2] || z >= o.max[2]) continue;
			free = free.flatMap((r) => subtract(r, [o.min[u], o.max[u]]));
		}
		const span = free.reduce((w, r) => (r[1] - r[0] > w[1] - w[0] ? r : w), [0, 0] as Range);
		const center = [0, 0, z] as [number, number, number];
		center[a] = plane;
		center[u] = (span[0] + span[1]) / 2;
		const normal = [0, 0, 0] as [number, number, number];
		normal[a] = s;
		return { span, center, normal, plane };
	}

	open(body: string, opening: Opening) {
		this.openings.push({ body, opening });
		return this;
	}

	emit(b: Builder, options: EmitOptions) {
		for (const body of this.bodies.values()) this.#emitBody(b, body, options);
	}

	#emitBody(b: Builder, body: Resolved, { seamBiasM, clipRims }: EmitOptions) {
		const { spec } = body;
		const outer = copy(body.box);
		if (seamBiasM > 0) this.#bias(outer, body, seamBiasM);
		const top = outer.max[2];
		const deck = spec.roof ? top - spec.roof.trayM : top;
		const core = copy(outer);
		core.max[2] = spec.roof?.tray ? deck - 0.02 : deck;
		const own = this.openings.filter((o) => o.body === spec.id).map((o) => o.opening);
		const depthByFace = new Map<Face, number>();
		for (const o of own) depthByFace.set(o.face, Math.max(depthByFace.get(o.face) ?? 0, o.depthM));
		for (const [face, d] of depthByFace) {
			const a = axisOf(face);
			if (signOf(face) > 0) core.max[a] -= d;
			else core.min[a] += d;
		}
		this.#core(b, body, core);
		for (const [face, d] of depthByFace)
			this.#skin(b, outer, core, face, d, own, spec.look, depthByFace);
		if (spec.roof) this.#roof(b, body, outer, deck, spec.roof, clipRims);
	}

	/** Emits the core; under a guest's `roofPocket` the top slab is split into a ring around
	 * the guest footprint (plus reveal) and the core below drops to the pocket floor. */
	#core(b: Builder, body: Resolved, core: MBox) {
		const guests = [...this.bodies.values()].filter((g) => g.spec.roofPocket?.host === body.spec.id);
		if (!guests.length) return boxOut(b, core, body.spec.look);
		const deck = core.max[2];
		const floor = Math.min(...guests.map((g) => deck - g.spec.roofPocket!.dropM));
		boxOut(b, { min: [...core.min], max: [core.max[0], core.max[1], floor] }, body.spec.look);
		let ring: MBox[] = [{ min: [core.min[0], core.min[1], floor], max: [...core.max] }];
		for (const g of guests) {
			const r = g.spec.roofPocket!.revealM;
			const hole: MBox = {
				min: [g.box.min[0] - r, g.box.min[1] - r, floor],
				max: [g.box.max[0] + r, g.box.max[1] + r, deck]
			};
			ring = ring.flatMap((piece) => splitXY(piece, hole));
		}
		for (const piece of ring) boxOut(b, piece, body.spec.look);
	}

	/** Pulls a face one bias inward wherever a later peer shares its plane: the
	 * lower-order body yields, so coplanar overlaps never z-fight. */
	#bias(box: MBox, body: Resolved, bias: number) {
		for (const other of this.bodies.values()) {
			if (other.order <= body.order) continue;
			for (const face of FACES) {
				const a = axisOf(face);
				const end = signOf(face) > 0 ? 'max' : 'min';
				if (Math.abs(box[end][a] - other.box[end][a]) > EPS) continue;
				const touches = ([0, 1, 2] as Axis[])
					.filter((k) => k !== a)
					.every((k) => overlaps([box.min[k], box.max[k]], [other.box.min[k], other.box.max[k]]));
				if (touches) box[end][a] -= signOf(face) * bias;
			}
		}
	}

	#skin(
		b: Builder,
		outer: MBox,
		core: MBox,
		face: Face,
		d: number,
		openings: readonly Opening[],
		body: Look,
		skinned: Map<Face, number>
	) {
		const a = axisOf(face);
		const s = signOf(face);
		const u = uAxisOf(face);
		const plane = s > 0 ? outer.max[a] : outer.min[a];
		const corePlane = plane - s * d;
		let u0 = outer.min[u];
		let u1 = outer.max[u];
		// Side skins yield the corner columns to front/back skins.
		if (a === 0) {
			u0 += skinned.get('-y') ?? 0;
			u1 -= skinned.get('+y') ?? 0;
		}
		const z0 = core.min[2];
		const z1 = core.max[2];
		const mine = openings.filter((o) => o.face === face);
		for (const r of splitAround([u0, u1], [z0, z1], mine))
			slab(b, a, u, [corePlane, plane], r.u, r.z, body);
		for (const o of mine) {
			const recess = plane - s * o.depthM;
			if (o.depthM < d - EPS) slab(b, a, u, [corePlane, recess], o.u, o.z, o.back ?? body);
			else if (o.back) slab(b, a, u, [corePlane, corePlane + s * 0.015], o.u, o.z, o.back);
			if (o.shape === 'arch') spandrels(b, face, plane, o, body);
		}
	}

	#roof(b: Builder, body: Resolved, outer: MBox, deck: number, roof: Roof, clip: boolean) {
		const { min, max } = outer;
		const t = roof.rimM;
		const rims: MBox[] = [
			{ min: [min[0], min[1], deck], max: [max[0], min[1] + t, max[2]] },
			{ min: [min[0], max[1] - t, deck], max: [max[0], max[1], max[2]] },
			{ min: [min[0], min[1] + t, deck], max: [min[0] + t, max[1] - t, max[2]] },
			{ min: [max[0] - t, min[1] + t, deck], max: [max[0], max[1] - t, max[2]] }
		];
		for (const rim of rims)
			for (const piece of clip ? this.#clip(rim, body) : [rim]) boxOut(b, piece, body.spec.look);
		if (roof.tray)
			boxOut(
				b,
				{ min: [min[0] + t, min[1] + t, deck - 0.02], max: [max[0] - t, max[1] - t, deck] },
				roof.tray
			);
	}

	/** Drops the stretch of a parapet that a guest body swallows whole. */
	#clip(rim: MBox, body: Resolved): MBox[] {
		const long: Axis = rim.max[0] - rim.min[0] > rim.max[1] - rim.min[1] ? 0 : 1;
		const cross: Axis = long === 0 ? 1 : 0;
		let pieces: Range[] = [[rim.min[long], rim.max[long]]];
		for (const other of this.bodies.values()) {
			if (other === body) continue;
			const o = other.box;
			const covers =
				o.min[cross] <= rim.min[cross] + EPS &&
				o.max[cross] >= rim.max[cross] - EPS &&
				o.min[2] <= rim.min[2] + EPS &&
				o.max[2] >= rim.max[2] - EPS;
			if (covers) pieces = pieces.flatMap((r) => subtract(r, [o.min[long], o.max[long]]));
		}
		return pieces
			.filter((r) => r[1] - r[0] > 0.02)
			.map((r) => {
				const piece = copy(rim);
				piece.min[long] = r[0];
				piece.max[long] = r[1];
				return piece;
			});
	}
}

/** Piece minus hole in plan: up to four slabs (full-depth x strips, then y strips). */
function splitXY(piece: MBox, hole: MBox): MBox[] {
	const [p0, p1, h0, h1] = [piece.min, piece.max, hole.min, hole.max];
	if (h0[0] >= p1[0] || h1[0] <= p0[0] || h0[1] >= p1[1] || h1[1] <= p0[1]) return [piece];
	const out: MBox[] = [];
	const x0 = Math.max(p0[0], h0[0]);
	const x1 = Math.min(p1[0], h1[0]);
	if (x0 > p0[0]) out.push({ min: [...p0], max: [x0, p1[1], p1[2]] });
	if (x1 < p1[0]) out.push({ min: [x1, p0[1], p0[2]], max: [...p1] });
	if (h0[1] > p0[1]) out.push({ min: [x0, p0[1], p0[2]], max: [x1, h0[1], p1[2]] });
	if (h1[1] < p1[1]) out.push({ min: [x0, h1[1], p0[2]], max: [x1, p1[1], p1[2]] });
	return out;
}

function translate(box: MBox, a: Axis, d: number) {
	box.min[a] += d;
	box.max[a] += d;
}

function subtract([a0, a1]: Range, [b0, b1]: Range): Range[] {
	if (b1 <= a0 || b0 >= a1) return [[a0, a1]];
	const out: Range[] = [];
	if (b0 > a0) out.push([a0, b0]);
	if (b1 < a1) out.push([b1, a1]);
	return out;
}

function boxOut(b: Builder, { min, max }: MBox, l: Look) {
	if (max[0] - min[0] < EPS || max[1] - min[1] < EPS || max[2] - min[2] < EPS) return;
	b.box(min[0], max[0], min[1], max[1], min[2], max[2], l);
}

/** Box spanning `aRange` along the face normal axis, `uRange` along the face and `zRange` up. */
function slab(b: Builder, a: Axis, u: Axis, aRange: Range, uRange: Range, zRange: Range, l: Look) {
	const box: MBox = { min: [0, 0, zRange[0]], max: [0, 0, zRange[1]] };
	box.min[a] = Math.min(...aRange);
	box.max[a] = Math.max(...aRange);
	box.min[u] = uRange[0];
	box.max[u] = uRange[1];
	boxOut(b, box, l);
}

/** Face rectangle minus opening rectangles, as merged row runs. */
function splitAround(u: Range, z: Range, openings: readonly Opening[]) {
	const clampU = (v: number) => Math.min(Math.max(v, u[0]), u[1]);
	const clampZ = (v: number) => Math.min(Math.max(v, z[0]), z[1]);
	const us = [...new Set([u[0], u[1], ...openings.flatMap((o) => o.u.map(clampU))])].sort(
		(p, q) => p - q
	);
	const zs = [...new Set([z[0], z[1], ...openings.flatMap((o) => o.z.map(clampZ))])].sort(
		(p, q) => p - q
	);
	const out: { u: Range; z: Range }[] = [];
	for (let j = 0; j < zs.length - 1; j++) {
		let start: number | undefined;
		for (let i = 0; i <= us.length - 1; i++) {
			const inside =
				i < us.length - 1 &&
				openings.some(
					(o) =>
						o.u[0] <= us[i] + EPS &&
						o.u[1] >= us[i + 1] - EPS &&
						o.z[0] <= zs[j] + EPS &&
						o.z[1] >= zs[j + 1] - EPS
				);
			const solid = i < us.length - 1 && !inside;
			if (solid && start === undefined) start = us[i];
			if (!solid && start !== undefined) {
				out.push({ u: [start, us[i]], z: [zs[j], zs[j + 1]] });
				start = undefined;
			}
		}
	}
	return out;
}

/** Fills the two corners above an arch's springing with fan triangles, flush with the face. */
function spandrels(b: Builder, face: Face, plane: number, o: Opening, l: Look) {
	const a = axisOf(face);
	const u = uAxisOf(face);
	const r = (o.u[1] - o.u[0]) / 2;
	const uc = (o.u[0] + o.u[1]) / 2;
	const spring = o.z[1] - r;
	const curve = arc(r, 8, 0, Math.PI).map(([cu, cz]): Vec2 => [uc + cu, spring + cz]);
	const halves: [Vec2, Vec2[]][] = [
		[[o.u[1], o.z[1]], curve.slice(0, 5)],
		[[o.u[0], o.z[1]], curve.slice(4)]
	];
	const inward = [0, 0, 0] as [number, number, number];
	inward[a] = -signOf(face);
	for (const [corner, pts] of halves)
		for (let i = 0; i < pts.length - 1; i++)
			fan(b, a, u, plane, inward, [corner, pts[i], pts[i + 1]], o.depthM, l);
}

function fan(
	b: Builder,
	a: Axis,
	u: Axis,
	plane: number,
	w: Vec3,
	tri: Vec2[],
	depth: number,
	l: Look
) {
	const at = ([pu, pz]: Vec2): Vec3 => {
		const p = [0, 0, pz] as [number, number, number];
		p[a] = plane;
		p[u] = pu;
		return p;
	};
	// Local frame with uVec × z = w, so a CCW profile extrudes outward-facing.
	const uVec: Vec3 = [-w[1], w[0], 0];
	const origin = at(tri[0]);
	let profile = tri.map((p): Vec2 => {
		const q = at(p);
		return [(q[0] - origin[0]) * uVec[0] + (q[1] - origin[1]) * uVec[1], q[2] - origin[2]];
	});
	const area =
		(profile[1][0] - profile[0][0]) * (profile[2][1] - profile[0][1]) -
		(profile[2][0] - profile[0][0]) * (profile[1][1] - profile[0][1]);
	if (Math.abs(area) < 1e-6) return;
	if (area < 0) profile = [profile[0], profile[2], profile[1]];
	b.extrude(profile, origin, uVec, [0, 0, 1], w, depth, l);
}

// ---------------------------------------------------------------------------------------------
// th-26 through the primitive

const GRID: OffsetGrid = { cellSizeM: 2.5, levelHeightM: 2.4, datumZ: 1.4 };
const camera: LabCamera = { bearing: -Math.PI / 4, elevation: 0.5, fill: 0.88, zoom: 1.0 };

const L = {
	concrete: look('concrete', { grain: { amount: 0.14, cellM: 0.18 } }),
	rose: look('rose', { grain: { amount: 0.05, cellM: 0.35 } }),
	navy: look('navy'),
	mint: look('mint'),
	mustard: look('mustard'),
	charcoal: look('charcoal'),
	dark: look('dark'),
	white: look('white'),
	glass: look('glass', { finish: 'gloss' })
} as const;

type Variant = Readonly<{
	tuned: boolean;
	relief: boolean;
	detail: 'ports' | 'basic' | 'full';
}>;

/** v1: brief's coarse offsets only. v2/v3: metric insets that land on the th-26 target bounds. */
export function bodies(tuned: boolean): GridAnchoredBody[] {
	const pink: GridAnchoredBody = {
		id: 'pink',
		look: L.rose,
		cells: { x: [-2, 1], y: [-1, 2], levels: [0, 3] },
		roof: { rimM: 0.35, trayM: 0.45 }
	};
	const navy: GridAnchoredBody = {
		id: 'navy',
		look: L.navy,
		cells: { x: [1, 2], y: [-1, 1], levels: [0, 4] },
		roof: { rimM: 0.32, trayM: 0.45, tray: L.charcoal },
		...(tuned
			? {
					growM: { '+x': 0.1, '+y': 1.4, '+z': 0.8 },
					insets: [
						{ into: 'pink', face: '+x', depthM: 1.3 },
						{ into: 'pink', face: '-y', protrudeM: 1.3 }
					]
				}
			: { offsetCells: [-0.5, -0.5, 0] as Vec3 })
	};
	const roofBox: GridAnchoredBody = {
		id: 'roof-box',
		look: L.mustard,
		cells: { x: [-2, -1], y: [0, 1], levels: [3, 4] },
		roof: { rimM: 0.22, trayM: 0.3, tray: L.dark },
		...(tuned
			? {
					growM: { '+x': 0.1, '+z': 0.25 },
					offsetCells: [0.56, 0.32, 0] as Vec3,
					insets: [{ into: 'pink', face: '+z', depthM: 0.45, deck: true }]
				}
			: { offsetCells: [0.5, 0.25, -0.25] as Vec3 })
	};
	const mint: GridAnchoredBody = {
		id: 'mint',
		look: L.mint,
		cells: { x: [2, 3], y: [-1, 1], levels: [-1, 3] },
		toGround: true,
		roof: { rimM: 0.25, trayM: 0.35 },
		...(tuned
			? {
					growM: { '+x': 0.3, '+y': -0.2, '+z': 0.6 },
					offsetCells: [0, 0.36, 0] as Vec3,
					insets: [{ into: 'navy', face: '+x', depthM: 1.0 }]
				}
			: { offsetCells: [-0.75, 0.25, 0] as Vec3 })
	};
	return [
		pink,
		{ id: 'pink-plinth', look: L.concrete, cells: pink.cells, supportOf: 'pink' },
		navy,
		{ id: 'navy-plinth', look: L.concrete, cells: navy.cells, supportOf: 'navy' },
		roofBox,
		mint
	];
}

function build(id: string, title: string, v: Variant): LabScene {
	const b = new Builder();
	const asm = new OffsetAssembly(GRID, bodies(v.tuned));
	const sill = 3.2;
	const door = asm.port('mint', '-y', sill + 1);

	const studio = v.detail !== 'ports' ? openings(asm, door, v.detail === 'full') : undefined;
	asm.emit(b, { seamBiasM: v.relief ? 0.008 : 0, clipRims: v.relief });
	portholes(b, asm, v.detail === 'full');
	if (v.detail === 'full' && studio) mullions(b, studio);
	stair(b, asm, door, sill, v.detail === 'full');

	return { id, title, drawables: b.parts, camera, focus: b.bounds(0.6) };
}

/** Openings resolve from ports: they sit on the stretch of each facade that stays exposed after
 * the offsets, so they follow the mass rather than the anchor. */
function openings(asm: OffsetAssembly, door: Port, full: boolean): Studio {
	const window = asm.port('pink', '-y', 4);
	const wx1 = window.span[1] - 0.2;
	asm.open('pink', { face: '-y', u: [wx1 - 2.7, wx1], z: [2.4, 6.7], depthM: 0.38, back: L.glass });

	const pinkTop = asm.box('pink').max[2];
	const deck = pinkTop - 0.45;
	asm.open('navy', {
		face: '-x',
		u: [0, 1.1],
		z: [deck, deck + 2.35],
		depthM: 0.4,
		back: L.charcoal
	});

	const rb = asm.box('roof-box');
	const slotMid = (rb.min[0] + rb.max[0]) / 2;
	const slotZ = rb.max[2] - 1.2;
	asm.open('roof-box', {
		face: '-y',
		u: [slotMid - 0.7, slotMid + 0.7],
		z: [slotZ, slotZ + 0.35],
		depthM: 0.3,
		back: L.charcoal
	});

	const [c0, c1] = [
		(door.span[0] + door.span[1]) / 2 - 0.6,
		(door.span[0] + door.span[1]) / 2 + 0.6
	];
	asm.open('mint', {
		face: '-y',
		u: [c0, c1],
		z: [3.2, 5.8],
		depthM: 0.4,
		back: L.charcoal,
		shape: full ? 'arch' : 'rect'
	});
	asm.open('mint', { face: '-y', u: [c0 - 0.1, c1 + 0.1], z: [6.3, 8.3], depthM: 1.0 });

	return { x: [wx1 - 2.7, wx1], z: [2.4, 6.7], y: window.plane + 0.38 };
}

type Studio = Readonly<{ x: Range; z: Range; y: number }>;

/** Three portholes per exposed navy face; on `-x` the port finds the strip that clears pink. */
function portholes(b: Builder, asm: OffsetAssembly, full: boolean) {
	for (const z of [3.2, 5.8, 8.4])
		for (const face of ['-x', '-y'] as Face[]) {
			const p = asm.port('navy', face, z);
			if (full) {
				b.disc(p.center, p.normal, 0.34, 0.08, L.white, 24);
				b.disc(p.center, p.normal, 0.26, 0.12, L.charcoal, 24);
			} else b.disc(p.center, p.normal, 0.3, 0.08, L.charcoal, 20);
		}
}

/** 4×5 white mullion grid on the recessed glass, plus the stair-rail hint behind it. */
function mullions(b: Builder, { x, z, y }: Studio) {
	const [f0, f1] = [y - 0.075, y - 0.02];
	for (let k = 0; k <= 4; k++) {
		const mx = x[0] + ((x[1] - x[0]) * k) / 4;
		b.box(mx - 0.04, mx + 0.04, f0, f1, z[0], z[1], L.white);
	}
	for (let k = 0; k <= 5; k++) {
		const mz = z[0] + ((z[1] - z[0]) * k) / 5;
		b.box(x[0], x[1], f0, f1, mz - 0.04, mz + 0.04, L.white);
	}
	b.rod(
		[x[0] + 0.3, y - 0.01, z[0] + 0.3],
		[x[1] - 0.4, y - 0.01, z[1] - 1.6],
		0.025,
		L.charcoal,
		8
	);
}

/** Stair hangs off the mint door port: landing spans the exposed facade, flight runs `-X` along
 * the navy front, solid steps make the wedge. */
function stair(b: Builder, asm: OffsetAssembly, door: Port, sill: number, full: boolean) {
	const navy = asm.box('navy');
	const face = door.plane;
	const front = navy.min[1];
	const outer = front - 1.3;
	const lx0 = door.span[0] + 0.2;
	const lx1 = door.span[1];
	b.box(lx0, lx1, outer, face, 0, sill, L.mustard);
	const count = 12;
	const run = 2.6;
	const x0 = lx0 - run;
	b.steps([x0, outer, 0], [1, 0], run, sill, front - outer, count, L.mustard, 0.35, true);

	const ry = outer + 0.06;
	const h = 0.95;
	const path: Vec3[] = [
		[x0 + 0.1, ry, sill / count + h],
		[lx0, ry, sill + h],
		[lx1 - 0.06, ry, sill + h],
		[lx1 - 0.06, face - 0.1, sill + h]
	];
	b.tube(path, 0.03, L.charcoal, 8);
	const every = full ? 1 : 4;
	const gap = full ? 0.3 : 0.8;
	const posts: Vec3[] = [];
	for (let k = 0; k <= count; k += every) {
		const x = x0 + 0.1 + ((lx0 - x0 - 0.1) * k) / count;
		posts.push([x, ry, Math.min(sill, ((x - x0) / run) * sill)]);
	}
	for (let x = lx0 + gap; x < lx1 - 0.1; x += gap) posts.push([x, ry, sill]);
	for (let y = ry + gap; y < face - 0.1; y += gap) posts.push([lx1 - 0.06, y, sill]);
	for (const p of posts) {
		const t =
			p[0] <= lx0
				? sill / count + h + ((p[0] - x0 - 0.1) / (lx0 - x0 - 0.1)) * (sill - sill / count)
				: sill + h;
		b.rod(p, [p[0], p[1], t], 0.012, L.charcoal, 6);
	}
}


// ---------------------------------------------------------------------------------------------
// v4: round-2 target massing on a 1.3 m datum, roof pocket, mint offset clear of navy

const GRID_V4: OffsetGrid = { cellSizeM: 2.5, levelHeightM: 2.4, datumZ: 1.3 };
const cameraV4: LabCamera = { bearing: -0.68, elevation: 0.45, fill: 0.88, zoom: 1.0 };

/** Disjoint cells; metric grow/offset/inset lands every mass on the round-2 bounds. Mint's
 * anchor cell x[2,3] stays clear of navy's x[1,2]; a −0.36-cell offset slides its mass 0.8 m
 * behind the navy edge. */
export function bodiesV4(): GridAnchoredBody[] {
	const pink: GridAnchoredBody = {
		id: 'pink',
		look: L.rose,
		cells: { x: [-2, 1], y: [-1, 2], levels: [0, 3] },
		growM: { '+x': -0.3, '+y': -0.3 },
		roof: { rimM: 0.35, trayM: 0.45 }
	};
	const navy: GridAnchoredBody = {
		id: 'navy',
		look: L.navy,
		cells: { x: [1, 2], y: [-1, 1], levels: [0, 4] },
		growM: { '+x': -0.3, '+y': 0.5, '+z': 0.5 },
		insets: [
			{ into: 'pink', face: '+x', depthM: 1.2 },
			{ into: 'pink', face: '-y', protrudeM: 1.0 }
		],
		roof: { rimM: 0.3, trayM: 0.4, tray: L.charcoal }
	};
	const roofBox: GridAnchoredBody = {
		id: 'roof-box',
		look: L.mustard,
		cells: { x: [-2, -1], y: [0, 1], levels: [3, 4] },
		growM: { '+y': -0.1, '+z': 0.2 },
		offsetCells: [0.56, 0.24, 0],
		insets: [{ into: 'pink', face: '+z', depthM: 0.6, deck: true }],
		roof: { rimM: 0.24, trayM: 0.3, tray: L.dark },
		roofPocket: { host: 'pink', revealM: 0.14, dropM: 0.55 }
	};
	const mint: GridAnchoredBody = {
		id: 'mint',
		look: L.mint,
		cells: { x: [2, 3], y: [-1, 1], levels: [-1, 3] },
		toGround: true,
		growM: { '-x': 1.7, '+y': -1.0, '+z': 0.5 },
		offsetCells: [-0.36, 0.12, 0],
		roof: { rimM: 0.3, trayM: 0.35, tray: L.dark }
	};
	return [
		pink,
		{ id: 'pink-plinth', look: L.concrete, cells: pink.cells, supportOf: 'pink' },
		navy,
		{ id: 'navy-plinth', look: L.concrete, cells: navy.cells, supportOf: 'navy' },
		roofBox,
		mint
	];
}

function buildV4(): LabScene {
	const b = new Builder();
	const asm = new OffsetAssembly(GRID_V4, bodiesV4());
	const sill = 2.8;
	const door = asm.port('mint', '-y', sill + 1);
	const right = door.span[1];
	const doorU: Range = [right - 2.0, right - 0.7];

	const window = asm.port('pink', '-y', 4);
	const wx: Range = [window.span[1] - 2.9, window.span[1] - 0.3];
	asm.open('pink', { face: '-y', u: wx, z: [2.2, 6.5], depthM: 0.45, back: L.glass });
	const deck = asm.box('pink').max[2] - 0.45;
	asm.open('navy', { face: '-x', u: [-0.3, 0.8], z: [deck, deck + 2.25], depthM: 0.4, back: L.charcoal });
	const rb = asm.box('roof-box');
	const slotMid = (rb.min[0] + rb.max[0]) / 2;
	asm.open('roof-box', {
		face: '-y',
		u: [slotMid - 0.65, slotMid + 0.65],
		z: [9.25, 9.6],
		depthM: 0.3,
		back: L.charcoal
	});
	asm.open('mint', { face: '-y', u: doorU, z: [sill, 5.5], depthM: 0.3, back: L.charcoal, shape: 'arch' });
	asm.open('mint', { face: '-y', u: [right - 2.3, right - 0.5], z: [6.1, 8.1], depthM: 1.3 });

	asm.emit(b, { seamBiasM: 0.008, clipRims: true });
	for (const z of [3.1, 5.6, 8.1])
		for (const face of ['-x', '-y'] as Face[]) {
			const p = asm.port('navy', face, z);
			b.disc(p.center, p.normal, 0.36, 0.06, L.white, 24);
			b.disc(p.center, p.normal, 0.28, 0.1, L.charcoal, 24);
		}
	mullions(b, { x: wx, z: [2.2, 6.5], y: window.plane + 0.45 });

	const navyBox = asm.box('navy');
	const mintBox = asm.box('mint');
	const xLanding = doorU[0] - 0.2;
	wedgeStair(
		b,
		{
			x0: xLanding - 2.1,
			xLanding,
			xEnd: mintBox.max[0] + 0.2,
			yOuter: navyBox.min[1] - 1.1,
			yFlight: navyBox.min[1],
			yFace: door.plane,
			rise: sill,
			count: 12
		},
		L.mustard,
		L.charcoal
	);
	return {
		id: 'pen-m2-v4',
		title: 'PEN m2 v4 — roof-pocket deck inset, mint offset clear of navy, wedge stair off the door port',
		drawables: b.parts,
		camera: cameraV4,
		focus: b.bounds(0.6)
	};
}

export const penScenes: Readonly<Record<string, () => LabScene>> = {
	'pen-m2-v1': () =>
		build('pen-m2-v1', 'PEN m2 v1 — raw ½-cell offsets, ¼-storey roof sink, grid-anchored ports', {
			tuned: false,
			relief: false,
			detail: 'ports'
		}),
	'pen-m2-v2': () =>
		build('pen-m2-v2', 'PEN m2 v2 — metric insets to th-26, seam bias and parapet relief', {
			tuned: true,
			relief: true,
			detail: 'basic'
		}),
	'pen-m2-v3': () =>
		build('pen-m2-v3', 'PEN m2 v3 — full th-26 detailing through the offset assembly', {
			tuned: true,
			relief: true,
			detail: 'full'
		}),
	'pen-m2-v4': buildV4
};
