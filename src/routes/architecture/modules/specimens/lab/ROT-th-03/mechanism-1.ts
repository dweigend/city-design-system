import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from '../../../lab/kit';
import {
	ROT_DIMS, ROT_LOOK as L, annulusArc, deg, drum, hopper, makeScene, openFrame, pier, rbox,
	rot2, rotSteps, skyTube, solarRoof, uHedge, uRamp
} from './shared';

/**
 * Mechanism 1 · local frame per level / per volume.
 * Every volume owns a plan grid (LocalFrame). A frame sits on a pivot in its parent's local metres,
 * turns by yawDeg around that pivot, then shifts its grid origin by offset (own metres). Yaw and
 * zBase accumulate down the hierarchy, so a crown inherits its drum's frame like nested grids.
 * Volumes are authored in cells (ix, iy) of their own frame; z is metres above the frame's zBase.
 */

export type LocalFrame = Readonly<{
	id: string;
	parent?: string;
	pivot: Vec2;
	offset: Vec2;
	yawDeg: number;
	cellM: number;
	zBase: number;
}>;

export type ResolvedFrame = Readonly<{ id: string; origin: Vec2; yaw: number; cellM: number; zBase: number }>;

/** A grid port: frame id, cell x, cell y, metres above the frame base. */
export type Port = readonly [frameId: string, gx: number, gy: number, gz: number];

/** Cell range [ix0, ix1, iy0, iy1] in a frame's grid. */
export type Cells = readonly [ix0: number, ix1: number, iy0: number, iy1: number];

const WORLD: ResolvedFrame = { id: 'world', origin: [0, 0], yaw: 0, cellM: 1, zBase: 0 };

export class FrameTree {
	readonly #frames = new Map<string, LocalFrame>();
	readonly #resolved = new Map<string, ResolvedFrame>();

	add(...frames: LocalFrame[]): this {
		for (const frame of frames) {
			if (this.#frames.has(frame.id)) throw new Error(`frame ${frame.id} exists`);
			if (frame.parent && !this.#frames.has(frame.parent)) throw new Error(`frame ${frame.id}: parent ${frame.parent} missing`);
			this.#frames.set(frame.id, frame);
		}
		return this;
	}

	/** World origin, cumulative yaw and base height of a frame. */
	resolveFrame(id: string): ResolvedFrame {
		const cached = this.#resolved.get(id);
		if (cached) return cached;
		const frame = this.#frames.get(id);
		if (!frame) throw new Error(`frame ${id} missing`);
		const parent = frame.parent ? this.resolveFrame(frame.parent) : WORLD;
		const yaw = parent.yaw + deg(frame.yawDeg);
		const pivot = rot2(frame.pivot[0], frame.pivot[1], parent.yaw);
		const offset = rot2(frame.offset[0], frame.offset[1], yaw);
		const resolved: ResolvedFrame = {
			id,
			origin: [parent.origin[0] + pivot[0] + offset[0], parent.origin[1] + pivot[1] + offset[1]],
			yaw,
			cellM: frame.cellM,
			zBase: parent.zBase + frame.zBase
		};
		this.#resolved.set(id, resolved);
		return resolved;
	}

	toWorld(id: string, gx: number, gy: number): Vec2 {
		const { origin, yaw, cellM } = this.resolveFrame(id);
		const [dx, dy] = rot2(gx * cellM, gy * cellM, yaw);
		return [origin[0] + dx, origin[1] + dy];
	}

	port([id, gx, gy, gz]: Port): Vec3 {
		return [...this.toWorld(id, gx, gy), this.resolveFrame(id).zBase + gz];
	}

	cursor(b: Builder, id: string): FrameCursor {
		return new FrameCursor(b, this, id);
	}
}

/** Authors volumes in one frame's grid and hands world geometry to the shared kit. */
export class FrameCursor {
	constructor(readonly b: Builder, readonly tree: FrameTree, readonly id: string) {}

	get frame(): ResolvedFrame {
		return this.tree.resolveFrame(this.id);
	}

	at(gx: number, gy: number): Vec2 {
		return this.tree.toWorld(this.id, gx, gy);
	}

	z(local: number): number {
		return this.frame.zBase + local;
	}

	port(gx: number, gy: number, gz: number): Vec3 {
		return this.tree.port([this.id, gx, gy, gz]);
	}

	#rect([ix0, ix1, iy0, iy1]: Cells) {
		const { cellM, yaw } = this.frame;
		const [cx, cy] = this.at((ix0 + ix1) / 2, (iy0 + iy1) / 2);
		return { cx, cy, w: Math.abs(ix1 - ix0) * cellM, d: Math.abs(iy1 - iy0) * cellM, yaw };
	}

	box(cells: Cells, z0: number, z1: number, look: Look) {
		const { cx, cy, w, d, yaw } = this.#rect(cells);
		rbox(this.b, cx, cy, this.z(z0), this.z(z1), w, d, yaw, look);
		return this;
	}

	poly(cells: readonly Vec2[], z0: number, z1: number, look: Look) {
		this.b.prism(cells.map(([x, y]) => this.at(x, y)), this.z(z0), this.z(z1), look);
		return this;
	}

	drum(gx: number, gy: number, rCells: number, z0: number, z1: number, look: Look, n = 32) {
		drum(this.b, ...this.at(gx, gy), rCells * this.frame.cellM, this.z(z0), this.z(z1), look, n);
		return this;
	}

	/** Ring sector; angles in degrees of the local frame. */
	ring(gx: number, gy: number, rIn: number, rOut: number, z0: number, z1: number, a0: number, a1: number, look: Look) {
		const { cellM, yaw } = this.frame;
		annulusArc(this.b, ...this.at(gx, gy), rIn * cellM, rOut * cellM, this.z(z0), this.z(z1), yaw + deg(a0), yaw + deg(a1), look, 24);
		return this;
	}

	hedgeU(cells: Cells, z0: number, z1: number, rimCells: number, open: 'N' | 'S' | 'E' | 'W', look: Look = L.hedge) {
		const { cx, cy, w, d, yaw } = this.#rect(cells);
		uHedge(this.b, cx, cy, w, d, this.z(z0), this.z(z1), yaw, rimCells * this.frame.cellM, open, look);
		return this;
	}

	/** Hedge planter: timber tray with a solid hedge cushion. */
	planter(cells: Cells, z0: number, trayH: number, hedgeH: number, inset = 0.4) {
		const [ix0, ix1, iy0, iy1] = cells;
		this.box(cells, z0, z0 + trayH, L.timberWarm);
		return this.box([ix0 + inset, ix1 - inset, iy0 + inset, iy1 - inset], z0 + trayH, z0 + trayH + hedgeH, L.hedge);
	}

	/** Flat roof: dark rim cap, light mounting plate, then a grid of flat solar tiles. */
	flatSolar(cells: Cells, zTop: number, nx = 4, ny = 3) {
		const [ix0, ix1, iy0, iy1] = cells;
		const inset = 0.3;
		const gap = 0.08;
		const x0 = ix0 + inset;
		const y0 = iy0 + inset;
		const w = (ix1 - ix0 - 2 * inset) / nx;
		const d = (iy1 - iy0 - 2 * inset) / ny;
		this.box(cells, zTop, zTop + 0.1, L.solarTrim)
			.box([x0, ix1 - inset, y0, iy1 - inset], zTop + 0.1, zTop + 0.12, L.metal);
		for (let i = 0; i < nx; i++)
			for (let j = 0; j < ny; j++)
				this.box([x0 + i * w + gap, x0 + (i + 1) * w - gap, y0 + j * d + gap, y0 + (j + 1) * d - gap], zTop + 0.12, zTop + 0.16, L.solar);
		return this;
	}

	solar(cells: Cells, zTop: number, tilt = 0.08) {
		const { cx, cy, w, d, yaw } = this.#rect(cells);
		solarRoof(this.b, cx, cy, this.z(zTop), w, d, yaw, tilt);
		return this;
	}

	/** Tapered funnel; both ends centred on the top cell range. */
	hopper(top: Cells, bottomW: number, bottomD: number, z0: number, z1: number, look: Look) {
		const { cx, cy, w, d, yaw } = this.#rect(top);
		const { cellM } = this.frame;
		hopper(this.b, cx, cy, this.z(z0), this.z(z1), bottomW * cellM, bottomD * cellM, w, d, yaw, look);
		return this;
	}

	openFrame(
		cells: Cells, z0: number, z1: number, storeys: number, baysX: number, baysY: number,
		postR: number, look: Look, opts: Parameters<typeof openFrame>[13] = {}
	) {
		const { cx, cy, w, d, yaw } = this.#rect(cells);
		openFrame(this.b, cx, cy, this.z(z0), this.z(z1), w, d, yaw, storeys, baysX, baysY, postR, look, opts);
		return this;
	}

	pier(gx: number, gy: number, z0: number, z1: number, sizeM: number, look: Look = L.concrete, round = false) {
		const [x, y] = this.at(gx, gy);
		if (round) pier(this.b, x, y, this.z(z0), this.z(z1), sizeM, look, true);
		else rbox(this.b, x, y, this.z(z0), this.z(z1), sizeM, sizeM, this.frame.yaw, look);
		return this;
	}
}

const { centres } = ROT_DIMS;
const C = 0.5; // volume grid: half-metre cells

function polar(r: number, angleDeg: number): Vec2 {
	return [r * Math.cos(deg(angleDeg)), r * Math.sin(deg(angleDeg))];
}

function frame(id: string, parent: string, pivot: Vec2, yawDeg: number, zBase: number, offset: Vec2 = [0, 0], cellM = C): LocalFrame {
	return { id, parent, pivot, offset, yawDeg, cellM, zBase };
}

/** Frame hierarchy: site → three polar hubs → volumes → crowns. */
export const M1_FRAMES: readonly LocalFrame[] = [
	{ id: 'site', pivot: [0, 0], offset: [0, 0], yawDeg: 0, cellM: 1, zBase: 0 },
	frame('hubL', 'site', centres.D1, 0, 0, [0, 0], 1),
	frame('hubM', 'site', centres.K, 0, 0, [0, 0], 1),
	frame('hubR', 'site', centres.D2, 0, 0, [0, 0], 1),
	// Left cluster: radial host D1, satellites turn CCW.
	frame('D1', 'hubL', [0, 0], 0, 0),
	frame('B1', 'hubL', [0.5, -6.5], 0, 2.5),
	frame('W2', 'B1', [3.25, 0], 10, 0, [2.3, 0.1]),
	frame('F1', 'hubL', polar(6.6, 211), 35, 0),
	frame('C1', 'D1', [-0.4, 0.6], 20, 7.5),
	// Centre: core K with cantilevered crown, rear core K2 with pavilion.
	frame('K', 'hubM', [0, 0], 0, 0),
	frame('C2', 'K', [-0.5, -1.5], -8, 11),
	frame('K2', 'hubM', [1.5, 5.5], -5, 0),
	frame('C3', 'K2', [0, 0], 0, 13.5, [-0.5, 0.5]),
	// Right cluster: radial host D2, satellites turn CW.
	frame('D2', 'hubR', [0, 0], 0, 6.5),
	frame('C4', 'D2', [0, 0.5], -30, 4.5),
	frame('B3', 'hubR', [-4.5, -4.5], -15, 4),
	frame('W3', 'B3', [2, 0], -15, 0, [2.5, 0.3]),
	frame('D3', 'hubR', [-2, -9.5], 0, 0),
	frame('F2', 'hubR', [4.5, -5], -3, 0),
	// Circulation anchors.
	frame('BLpier', 'site', [-8, -10], 38, 0)
];

function buildLeft(t: FrameTree, b: Builder) {
	const d1 = t.cursor(b, 'D1');
	d1.drum(0, 0, 11, 0, 7.5, L.concrete, 40)
		.drum(0, 0, 8.4, 7.5, 7.56, L.hedgeDark, 32)
		.ring(0, 0, 8.6, 10.6, 7.5, 8.7, -25, 250, L.hedge);

	const b1 = t.cursor(b, 'B1');
	b1.box([-6.5, 6.5, -4.5, 4.5], 0, 4, L.concrete)
		.pier(-5, -3.5, -2.5, 0, 0.4)
		.pier(5, -3.5, -2.5, 0, 0.4)
		.box([-5.4, 3.4, -4.4, 2.4], 4, 4.25, L.timberWarm)
		.hedgeU([-5, 3, -4, 2], 4.25, 5.2, 1.6, 'N');

	const w2 = t.cursor(b, 'W2');
	const w2Plan: Vec2[] = [[-6, -3.5], [4.5, -3.5], [6, -1], [6, 3.5], [-6, 3.5]];
	w2.poly(w2Plan, 0, 3, L.timber)
		.poly(w2Plan, 3, 3.2, L.timberWarm)
		.box([2.5, 5, -3.6, -3.45], 0.4, 2.6, L.charcoal)
		.planter([-4.5, -1, 0.5, 3], 3.2, 0.3, 0.7)
		.pier(-2, -2.5, -2.5, 0, 0.35)
		.pier(4, -2.5, -2.5, 0, 0.35)
		.pier(4, 2.5, -2.5, 0, 0.35);

	const f1 = t.cursor(b, 'F1');
	f1.box([-3, 1.8, -6, 6], 1.2, 6.6, L.timber)
		.box([-3.15, -2.95, -3, 3], 2, 5.6, L.glass)
		.openFrame([-3.6, 3.6, -8, 8], 0, 3.8, 1, 1, 2, 0.09, L.teal, { xBrace: true })
		.openFrame([-3.6, 3.6, -8, 8], 3.8, 7.6, 1, 1, 2, 0.09, L.teal);

	const c1 = t.cursor(b, 'C1');
	const c1Cells: Cells = [-5, 5, -4.6, 4.6];
	c1.hopper(c1Cells, 5, 4.4, 0, 2.2, L.metal)
		.box(c1Cells, 2.2, 5.2, L.white)
		.solar(c1Cells, 5.2);
}

function buildCentre(t: FrameTree, b: Builder) {
	t.cursor(b, 'K')
		.box([-4, 4, -4, 4], 0, 11, L.concrete)
		.box([-0.6, 0.6, -4.12, -3.95], 3.5, 8.5, L.charcoal)
		.box([4, 6.5, -3, 4], 8.2, 8.5, L.timberWarm);

	const c2Cells: Cells = [-7, 7, -5, 5];
	t.cursor(b, 'C2')
		.box([-7.2, 7.2, -5.2, 5.2], -0.25, 0, L.charcoal)
		.box(c2Cells, 0, 3, L.white)
		.box([3, 5.5, -5.12, -4.95], 0.3, 2.5, L.charcoal)
		.solar(c2Cells, 3);

	t.cursor(b, 'K2').box([-3, 3, -3, 3], 0, 13.5, L.concrete);

	const c3Cells: Cells = [-7, 7, -4.5, 4.5];
	t.cursor(b, 'C3')
		.box([-8, 10, -6, 6], -0.3, 0, L.timberWarm)
		.box(c3Cells, 0, 3.3, L.white)
		.box([-5, -3.6, -4.62, -4.45], 0, 2.2, L.timber)
		.solar(c3Cells, 3.3)
		.box([9.85, 10, -6, 6], 0, 1, L.glass)
		.openFrame([-8, 10, -6, 6], -0.3, 3.6, 1, 3, 2, 0.08, L.teal);
}

function buildRight(t: FrameTree, b: Builder) {
	t.cursor(b, 'D2')
		.drum(0, 0, 3, -6.5, 0, L.concrete, 24)
		.drum(0, 0, 8, 0, 4.5, L.concrete, 36)
		.drum(0, 0, 6, 4.5, 4.56, L.hedgeDark, 28)
		.ring(0, 0, 6.2, 7.8, 4.5, 5.5, 140, 400, L.hedge);

	const c4Cells: Cells = [-4.5, 4.5, -4.5, 4.5];
	t.cursor(b, 'C4')
		.box(c4Cells, 0, 3, L.white)
		.box([1.2, 3.2, -4.62, -4.45], 0.1, 2.4, L.charcoal)
		.box([-3, -1.5, -4.62, -4.45], 1.2, 2, L.charcoal)
		.solar(c4Cells, 3);

	t.cursor(b, 'B3')
		.box([-4, 4, -4.5, 4.5], 0, 6, L.concrete)
		.box([-2, -0.6, -4.62, -4.45], 1, 4.6, L.charcoal)
		.pier(-2, 0, -4, 0, 1.1)
		.box([-3.4, 3.4, -3.8, 3.8], 6, 6.25, L.timberWarm)
		.hedgeU([-3, 3, -3.4, 3.4], 6.25, 7.2, 1.2, 'N');

	const w3Plan: Vec2[] = [[-5, -3.5], [2, -3.5], [5, -1.5], [5, 3.5], [-5, 3.5]];
	t.cursor(b, 'W3')
		.poly(w3Plan, 0, 2.45, L.timber)
		.poly(w3Plan, 2.45, 2.6, L.concreteDark)
		.poly(w3Plan, 2.6, 5, L.timberWarm)
		.box([-1, 1.5, -3.62, -3.45], 3.1, 4.6, L.glass)
		.pier(-3, -2.5, -4, 0, 0.35)
		.pier(3, 2.5, -4, 0, 0.35);

	t.cursor(b, 'D3')
		.drum(0, 0, 4.5, 0, 8, L.concrete, 28)
		.planter([-2, 1.5, -1.5, 1.5], 8, 0.3, 0.7);

	const f2 = t.cursor(b, 'F2');
	const deck = (z: number) => f2.box([-6, 6, -6, 6], z - 0.2, z, L.timberWarm);
	f2.box([-5.6, 1, -4, 5.6], 0, 3.13, L.timber)
		.box([-5.6, -1, -3, 5.6], 3.33, 6.47, L.timber)
		.box([-1, 5.6, -3, 5.6], 3.33, 6.47, L.glass)
		.box([-5.6, -1, 0, 5.6], 6.67, 9.4, L.timberWarm);
	deck(3.33);
	deck(6.67);
	f2.planter([0.5, 5.8, -5.9, -4.4], 3.33, 0.4, 0.55, 0.3)
		.box([-6, 6, -6.05, -5.95], 7.07, 7.67, L.glass)
		.openFrame([-6, 6, -6, 6], 0, 10, 3, 2, 2, 0.09, L.teal, { railH: 0.9 });
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const yawDegOf = (a: Vec3, b: Vec3) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;

function buildCirculation(t: FrameTree, b: Builder) {
	// Cobalt ramp BL: front pier frame → landing in K's grid.
	const bl = t.cursor(b, 'BLpier');
	bl.pier(0, 0, 0, 1.8, 0.7);
	const blFrom = t.port(['BLpier', -1.5, 0, 2.1]);
	const blTo = t.port(['K', 2, -10, 3.5]);
	uRamp(b, blFrom, blTo, 1.7, 0.9, 0.3, L.cobalt);
	t.cursor(b, 'K').pier(2, -9, 0, 3.2, 0.7).box([-1, 5, -11, -4], 3.2, 3.5, L.concrete);

	// Cobalt stair BS: its own frame branches off BL at Δ ≈ −133°.
	const fork = lerp3(blFrom, blTo, 0.6);
	t.add(frame('BS', 'site', [fork[0], fork[1]], yawDegOf(blFrom, blTo) - 133, 0));
	const stairRun = 5;
	const stairW = 1.3;
	const stairTop = 0.9;
	const bottom = t.port(['BS', (stairTop + stairRun) / C, stairW / 2 / C, 0]);
	const downYaw = t.resolveFrame('BS').yaw;
	rotSteps(b, bottom, downYaw + Math.PI, stairRun, fork[2], stairW, 14, L.cobalt, { thickness: 0.25, wallH: 0.45 });

	// Orange scissor OA/OB: folded pair leaving W2's deck, one up to B3, one down to a front pier.
	const oaFrom = t.port(['W2', 2, -2.5, 3.2]);
	const oaTo = t.port(['B3', -4.2, 0.5, 4.5]);
	uRamp(b, oaFrom, oaTo, 1.9, 1.05, 0.32, L.orange);
	const obFrom = t.port(['W2', 4, 2.4, 3.2]);
	const obTo = t.port(['B3', 2.5, -6.2, -1.5]);
	uRamp(b, obFrom, obTo, 1.9, 1.05, 0.32, L.orange);
	t.cursor(b, 'B3').pier(2.5, -6.2, -4, -1.85, 0.6);

	// Sky-tubes at crown level, port to port.
	skyTube(b, t.port(['C1', 4.6, -2.5, 4.0]), t.port(['C2', -6.6, 3.5, 0.6]), 0.4, L.charcoal);
	skyTube(b, t.port(['C2', 6.6, 3.5, 1.6]), t.port(['C4', -4.1, -1.5, 1.6]), 0.4, L.charcoal);
}

function m1r1(): LabScene {
	const tree = new FrameTree().add(...M1_FRAMES);
	const b = new Builder();
	buildLeft(tree, b);
	buildCentre(tree, b);
	buildRight(tree, b);
	buildCirculation(tree, b);
	return makeScene('ROT-th-03-m1-r1', 'ROT · M1 local frames · r1', b);
}

// ── Round 2 ─────────────────────────────────────────────────────────────────────────────────────
// Same frame mechanism; a config moves pivots, yaws and z bases. The orange spine now owns a landing
// frame OL docked on W2's right face: both arms leave OL by port, the upper one ends on a B3 port,
// the lower one on a ground pad placed in hubR's grid. The landing plan is mitred to both arm starts.

type Pose = Readonly<{ pivot: Vec2; yaw: number }>;
type Looks = Readonly<{ concrete: Look; concreteDark: Look; timber: Look; timberWarm: Look; facet: Look }>;

type R2Config = Readonly<{
	id: string;
	title: string;
	spread: number; // |x| of the left and right hubs (r1: 9)
	pierH: number; // lift of B1 and its wing W2 = exposed pier height
	f1: Readonly<{ r: number; lift: number; split: number }>;
	kHalf: number; // half width of core K in cells
	c1: Pose;
	c2: Pose & Readonly<{ cells: Cells }>;
	c3Yaw: number;
	c4: Pose;
	spine: Readonly<{ width: number; wallH: number; floorT: number; landZ: number; landLen: number; upperZ: number; pad: Vec2; padLen: number }>;
	blue: Readonly<{ pier: Vec2; pierSize: number; z0: number; z1: number; forkT: number; bsDelta: number; bsRun: number }>;
	looks: Looks;
	facets: boolean;
	polish?: R3Polish;
}>;

/** Round 3 additions; absent in r2a/r2b, so their output stays unchanged. */
type R3Polish = Readonly<{
	base: Cells; // concrete base mass under B3, in B3 cells, from site ground to B3's underside
	dock: readonly [gx: number, gy: number, gz: number]; // lower orange arm port on the base's left face (B3 frame)
	battens: Readonly<{ pitch: number; width: number }>; // vertical timber battens on W2/W3 fronts, in cells
	c3: Readonly<{ baysX: number; baysY: number; postR: number; railZ: number }>;
	f2: Readonly<{ deckT: number; postR: number }>;
}>;

/** Vertical battens proud of a wing's front face (y = face), in the wing's cells. */
function battens(cur: FrameCursor, x0: number, x1: number, face: number, z0: number, z1: number, p: R3Polish['battens'], l: Look) {
	for (let x = x0 + p.pitch / 2; x < x1; x += p.pitch)
		cur.box([x - p.width / 2, x + p.width / 2, face - p.width, face], z0, z1, l);
}

const smooth = (color: string, amount: number) => look(color, { grain: { amount, cellM: 0.4 }, edge: true });

const LOOKS_SMOOTH: Looks = {
	concrete: smooth('concrete', 0.035),
	concreteDark: smooth('concrete-dark', 0.035),
	timber: smooth('timber', 0.03),
	timberWarm: smooth('timber-warm', 0.03),
	facet: smooth('timber-warm', 0.03)
};

const LOOKS_CONTRAST: Looks = {
	concrete: smooth('concrete', 0.05),
	concreteDark: smooth('concrete-dark', 0.05),
	timber: smooth('timber', 0.04),
	timberWarm: smooth('timber-warm', 0.04),
	facet: smooth('osb', 0.04)
};

function r2Frames(c: R2Config): LocalFrame[] {
	return [
		{ id: 'site', pivot: [0, 0], offset: [0, 0], yawDeg: 0, cellM: 1, zBase: 0 },
		frame('hubL', 'site', [-c.spread, centres.D1[1]], 0, 0, [0, 0], 1),
		frame('hubM', 'site', centres.K, 0, 0, [0, 0], 1),
		frame('hubR', 'site', [c.spread, centres.D2[1]], 0, 0, [0, 0], 1),
		frame('D1', 'hubL', [0, 0], 0, 0),
		frame('B1', 'hubL', [0.5, -6.5], 0, c.pierH),
		frame('W2', 'B1', [3.25, 0], 10, 0, [2.3, 0.1]),
		frame('F1', 'hubL', polar(c.f1.r, 211), 35, 0),
		frame('C1', 'D1', c.c1.pivot, c.c1.yaw, 7.5),
		frame('K', 'hubM', [0, 0], 0, 0),
		frame('C2', 'K', c.c2.pivot, c.c2.yaw, 11),
		frame('K2', 'hubM', [1.5, 5.5], -5, 0),
		frame('C3', 'K2', [0, 0], c.c3Yaw, 13.5, [-0.5, 0.5]),
		frame('D2', 'hubR', [0, 0], 0, 6.5),
		frame('C4', 'D2', c.c4.pivot, c.c4.yaw, 4.5),
		frame('B3', 'hubR', [-4.5, -4.5], -15, 4),
		frame('W3', 'B3', [2, 0], -15, 0, [2.5, 0.3]),
		frame('D3', 'hubR', [-2, -9.5], 0, 0),
		frame('F2', 'hubR', [4.5, -5], -3, 0),
		// Circulation: the orange landing undoes W2's yaw so it reads square to the site.
		frame('OL', 'W2', [3, -0.6], -10, c.spine.landZ),
		frame('BLpier', 'site', c.blue.pier, 35, 0)
	];
}

/** Timber wing with an optional chamfered nose split off by a dark reveal. */
function facetedWing(cur: FrameCursor, x0: number, xs: number, x1: number, y0: number, y1: number, h: number, c: R2Config) {
	const nose: Vec2[] = [[xs, y0], [x1 - 1.5, y0], [x1, y0 + 2.5], [x1, y1], [xs, y1]];
	if (!c.facets) return cur.poly([[x0, y0], ...nose.slice(1, 4), [x0, y1]], 0, h, c.looks.timber);
	return cur.poly([[x0, y0], [xs, y0], [xs, y1], [x0, y1]], 0, h, c.looks.timber)
		.poly(nose, 0, h, c.looks.facet)
		.box([xs - 0.1, xs + 0.1, y0 - 0.06, y1 + 0.06], 0.15, h - 0.15, L.charcoal);
}

function buildLeft2(t: FrameTree, b: Builder, c: R2Config) {
	const M = c.looks;
	t.cursor(b, 'D1')
		.drum(0, 0, 11, 0, 7.5, M.concrete, 40)
		.drum(0, 0, 8.4, 7.5, 7.56, L.hedgeDark, 32)
		.ring(0, 0, 8.6, 10.6, 7.5, 8.7, -25, 250, L.hedge);

	t.cursor(b, 'B1')
		.box([-6.5, 6.5, -4.5, 4.5], 0, 4, M.concrete)
		.pier(-5, -3.5, -c.pierH, 0, 0.4, M.concrete)
		.pier(5, -3.5, -c.pierH, 0, 0.4, M.concrete)
		.box([-5.4, 3.4, -4.4, 2.4], 4, 4.25, M.timberWarm)
		.hedgeU([-5, 3, -4, 2], 4.25, 5.2, 1.6, 'N');

	const w2 = t.cursor(b, 'W2');
	facetedWing(w2, -6, 2, 6, -3.5, 3.5, 3, c);
	w2.poly([[-6, -3.5], [4.5, -3.5], [6, -1], [6, 3.5], [-6, 3.5]], 3, 3.2, M.timberWarm)
		.box([2.6, 4.4, -3.6, -3.45], 0.5, 2.5, L.charcoal)
		.planter([-4.5, -1, 0.5, 3], 3.2, 0.3, 0.6)
		.pier(-2, -2.5, -c.pierH, 0, 0.3, M.concrete)
		.pier(4, 2.5, -c.pierH, 0, 0.3, M.concrete);
	if (c.polish) battens(w2, -6, 2, -3.5, 0.15, 2.85, c.polish.battens, M.timberWarm);

	const { lift, split } = c.f1;
	t.cursor(b, 'F1')
		.box([-3, 1.8, -6, 6], lift, lift + 5.4, M.timber)
		.box([-3.15, -2.95, -3, 3], lift + 0.8, lift + 4.4, L.glass)
		.openFrame([-3.6, 3.6, -8, 8], 0, split, 1, 1, 2, 0.08, L.teal, { xBrace: true })
		.openFrame([-3.6, 3.6, -8, 8], split, split + 3.8, 1, 1, 2, 0.08, L.teal);

	const c1Cells: Cells = [-5, 5, -4.6, 4.6];
	t.cursor(b, 'C1')
		.hopper(c1Cells, 5, 4.4, 0, 2.2, L.metal)
		.box(c1Cells, 2.2, 5.2, L.white)
		.flatSolar(c1Cells, 5.2, 4, 3);
}

function buildCentre2(t: FrameTree, b: Builder, c: R2Config) {
	const M = c.looks;
	const k = c.kHalf;
	t.cursor(b, 'K')
		.box([-k, k, -k, k], 0, 11, M.concrete)
		.box([-0.5, 0.5, -k - 0.12, -k + 0.05], 3.5, 8.5, L.charcoal)
		.box([k, k + 2.5, -2.5, 3.5], 8.2, 8.45, M.timberWarm)
		// Stair-bay landing where the cobalt ramp arrives, plus the concrete stair up to it.
		.box([-1.5, 8.5, -11, 0], 2.6, 2.9, M.concrete)
		.pier(8, -6.6, 0, 2.6, 0.35, M.concrete);
	rotSteps(b, t.port(['K', 8, -18.8, 0]), deg(90) + t.resolveFrame('K').yaw, 3.8, 2.9, 1.6, 12, M.concreteDark, { solid: true });

	const c2 = c.c2.cells;
	const [x0, x1, y0, y1] = c2;
	t.cursor(b, 'C2')
		.box([x0 + 0.2, x1 - 0.2, y0 + 0.2, y1 - 0.2], -0.15, 0, L.charcoal)
		.box(c2, 0, 3, L.white)
		.flatSolar(c2, 3, 4, 3);

	t.cursor(b, 'K2').box([-3, 3, -3, 3], 0, 13.5, M.concrete);

	const c3Cells: Cells = [-7, 7, -4.5, 4.5];
	const p3 = c.polish?.c3;
	t.cursor(b, 'C3')
		.box([-8, 10, -6, 6], -0.3, 0, M.timberWarm)
		.box(c3Cells, 0, 3.3, L.white)
		.box([-5, -3.6, -4.62, -4.45], 0, 2.2, M.timber)
		.flatSolar(c3Cells, 3.3, 4, 3)
		.box([9.85, 10, -6, 6], 0, 1, L.glass)
		.openFrame([-8, 10, -6, 6], -0.3, 3.6, 1, p3?.baysX ?? 3, p3?.baysY ?? 2, p3?.postR ?? 0.07, L.teal);
	if (!p3) return;
	// Slim horizontal railing round the pavilion deck, corner post to corner post.
	const rim: Vec2[] = [[-8, -6], [10, -6], [10, 6], [-8, 6]];
	rim.forEach(([x, y], i) => {
		const [nx, ny] = rim[(i + 1) % rim.length];
		b.rod(t.port(['C3', x, y, p3.railZ]), t.port(['C3', nx, ny, p3.railZ]), p3.postR / 2, L.teal, 4);
	});
}

function buildRight2(t: FrameTree, b: Builder, c: R2Config) {
	const M = c.looks;
	t.cursor(b, 'D2')
		.drum(0, 0, 3, -6.5, 0, M.concrete, 24)
		.drum(0, 0, 8, 0, 4.5, M.concrete, 36)
		.drum(0, 0, 6, 4.5, 4.56, L.hedgeDark, 28)
		.ring(0, 0, 6.2, 7.8, 4.5, 5.5, 140, 400, L.hedge);

	// C4: small recessed openings on the right face and the front face, nothing on the left.
	const c4Cells: Cells = [-4.5, 4.5, -4.5, 4.5];
	t.cursor(b, 'C4')
		.box(c4Cells, 0, 3, L.white)
		.box([4.25, 4.52, -2.6, -0.4], 0.2, 2.4, L.charcoal)
		.box([4.25, 4.52, 1.2, 2.4], 1.4, 2.3, L.charcoal)
		.box([1.4, 2.6, -4.52, -4.25], 1.4, 2.3, L.charcoal)
		.flatSolar(c4Cells, 3, 3, 3);

	const b3 = t.cursor(b, 'B3')
		.box([-4, 4, -4.5, 4.5], 0, 6, M.concrete)
		.box([-2, -0.6, -4.62, -4.45], 1, 4.6, L.charcoal);
	// r3: a concrete base mass under B3 replaces the single pier and receives the lower orange arm.
	if (c.polish) b3.box(c.polish.base, -b3.frame.zBase, 0, M.concrete);
	else b3.pier(-2, 0, -4, 0, 1, M.concrete);
	b3.box([-3.4, 3.4, -3.8, 3.8], 6, 6.25, M.timberWarm)
		.hedgeU([-3, 3, -3.4, 3.4], 6.25, 7.2, 1.2, 'N');

	const w3 = t.cursor(b, 'W3');
	facetedWing(w3, -5, 0.5, 5, -3.5, 3.5, 2.45, c);
	if (c.polish) battens(w3, -5, 0.5, -3.5, 0.15, 2.3, c.polish.battens, M.timberWarm);
	w3.poly([[-5, -3.5], [3.5, -3.5], [5, -1], [5, 3.5], [-5, 3.5]], 2.45, 2.6, M.concreteDark)
		.poly([[-5, -3.5], [3.5, -3.5], [5, -1], [5, 3.5], [-5, 3.5]], 2.6, 5, c.facets ? M.facet : M.timberWarm)
		.box([-1, 1.5, -3.62, -3.45], 3.1, 4.6, L.glass)
		.pier(-3, -2.5, -4, 0, 0.3, M.concrete)
		.pier(3, 2.5, -4, 0, 0.3, M.concrete);

	t.cursor(b, 'D3')
		.drum(0, 0, 4.5, 0, 8, M.concrete, 28)
		.planter([-2, 1.5, -1.5, 1.5], 8, 0.3, 0.6);

	// F2: open veranda, slim timber cores at the back, glass set back, low front planter.
	const f2 = t.cursor(b, 'F2');
	const deckT = c.polish?.f2.deckT ?? 0.15;
	for (const z of [3.33, 6.67]) f2.box([-6, 6, -6, 6], z - deckT, z, M.timberWarm);
	f2.box([-5.6, -1.5, -2, 5.6], 0, 3.33 - deckT, M.timber)
		.box([-1.5, 5.6, 1.5, 5.6], 0, 3.33 - deckT, L.glass)
		.box([-5.6, -2.5, -1, 5.6], 3.33, 6.67 - deckT, M.timber)
		.box([-2.5, 5.6, 2, 5.6], 3.33, 6.67 - deckT, L.glass)
		.box([-5.6, -1, 1, 5.6], 6.67, 9.1, M.timberWarm)
		.planter([0.5, 5.8, -5.9, -4.7], 3.33, c.polish ? 0.2 : 0.25, c.polish ? 0.3 : 0.35, 0.25)
		.box([-6, 6, -6.04, -5.96], 7.07, 7.6, L.glass)
		.openFrame([-6, 6, -6, 6], 0, 10, 3, 2, 2, c.polish?.f2.postR ?? 0.06, L.teal, { railH: 0.9 });
}

const right2 = (a: Vec3, to: Vec3): Vec2 => {
	const dx = to[0] - a[0];
	const dy = to[1] - a[1];
	const run = Math.hypot(dx, dy);
	return [dy / run, -dx / run];
};

/** Prism wall along edge p→q, offset to the left (inside a counterclockwise plan). */
function edgeWall(b: Builder, p: Vec2, q: Vec2, thick: number, z0: number, z1: number, l: Look) {
	const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
	if (len < 1e-3) return;
	const n: Vec2 = [-(q[1] - p[1]) / len * thick, (q[0] - p[0]) / len * thick];
	b.prism([p, q, [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]], z0, z1, l);
}

/** Orange V-spine: mitred landing on OL, upper arm to B3, lower arm to a ground pad. */
function buildSpine(t: FrameTree, b: Builder, c: R2Config) {
	const { width, wallH, floorT, landLen, upperZ, pad, padLen } = c.spine;
	const hw = width / 2;
	const a = hw + 0.1;
	const ol = t.resolveFrame('OL');
	const at = (x: number, y: number): Vec3 => t.port(['OL', x / C, y / C, 0]);
	const upFrom = at(landLen, a);
	const upTo = t.port(['B3', -4.25, 0.4, upperZ]);
	const lowFrom = at(landLen, -a);
	const padAt = t.toWorld('hubR', pad[0], pad[1]);
	// r3: the lower arm docks into the left face of B3's base mass instead of a foreground pad.
	const lowTo: Vec3 = c.polish ? t.port(['B3', ...c.polish.dock]) : [padAt[0], padAt[1], floorT];
	const ru = right2(upFrom, upTo);
	const rl = right2(lowFrom, lowTo);
	const corner = (p: Vec3, r: Vec2, s: number): Vec2 => [p[0] + r[0] * s * hw, p[1] + r[1] * s * hw];
	const lowOuter = corner(lowFrom, rl, 1);
	const lowInner = corner(lowFrom, rl, -1);
	const upInner = corner(upFrom, ru, 1);
	const upOuter = corner(upFrom, ru, -1);
	const localY = (p: Vec2) => rot2(p[0] - ol.origin[0], p[1] - ol.origin[1], -ol.yaw)[1];
	const tail = (p: Vec2): Vec2 => { const q = at(-0.8, localY(p)); return [q[0], q[1]]; };
	const plan: Vec2[] = [tail(lowOuter), lowOuter, lowInner, upInner, upOuter, tail(upOuter)];
	const z = ol.zBase;
	const wallT = Math.min(floorT, width / 4);
	b.prism(plan, z - floorT, z, L.orange);
	edgeWall(b, plan[0], plan[1], wallT, z, z + wallH, L.orange);
	edgeWall(b, plan[2], plan[3], wallT, z, z + wallH, L.orange);
	edgeWall(b, plan[4], plan[5], wallT, z, z + wallH, L.orange);
	uRamp(b, upFrom, upTo, width, wallH, floorT, L.orange);
	uRamp(b, lowFrom, lowTo, width, wallH, floorT, L.orange);
	if (c.polish) return;
	const run =Math.hypot(lowTo[0] - lowFrom[0], lowTo[1] - lowFrom[1]);
	const dir: Vec2 = [(lowTo[0] - lowFrom[0]) / run, (lowTo[1] - lowFrom[1]) / run];
	uRamp(b, lowTo, [lowTo[0] + dir[0] * padLen, lowTo[1] + dir[1] * padLen, lowTo[2]], width, wallH, floorT, L.orange);
}

/** Cobalt ramp BL on one slim front pier; stair BS forks off its right edge at an acute angle. */
function buildBlue(t: FrameTree, b: Builder, c: R2Config) {
	const { pierSize, z0, z1, forkT, bsDelta, bsRun } = c.blue;
	const floorT = 0.3;
	const blueW = 1.7;
	t.cursor(b, 'BLpier').pier(0, 0, 0, z0 - floorT, pierSize, c.looks.concrete);
	const from = t.port(['BLpier', -2.4, 0, z0]);
	const to = t.port(['K', 2.4, -10.4, z1]);
	uRamp(b, from, to, blueW, 0.85, floorT, L.cobalt);

	const fork = lerp3(from, to, forkT);
	const r = right2(from, to);
	const edge: Vec2 = [fork[0] + r[0] * blueW / 2, fork[1] + r[1] * blueW / 2];
	t.add(frame('BS', 'site', edge, yawDegOf(from, to) + 180 + bsDelta, 0));
	const stairW = 1.2;
	const gap = 0.05;
	const top = 0.35;
	const bs = t.cursor(b, 'BS');
	bs.box([-0.3 / C, top / C, 0, (gap + stairW) / C], fork[2] - 0.25, fork[2] - 0.01, L.cobalt);
	const bottom = t.port(['BS', (top + bsRun) / C, (gap + stairW) / C, 0]);
	rotSteps(b, bottom, t.resolveFrame('BS').yaw + Math.PI, bsRun, fork[2] - 0.01, stairW, 14, L.cobalt, { thickness: 0.22, wallH: 0.4 });
}

function buildCirculation2(t: FrameTree, b: Builder, c: R2Config) {
	buildBlue(t, b, c);
	buildSpine(t, b, c);
	// Sky-tubes: level port pairs, so both read as horizontal bridges through clear air.
	const [cx0, cx1] = c.c2.cells;
	skyTube(b, t.port(['C1', 4.4, -2.5, 4.5]), t.port(['C2', cx0 + 0.6, 3, 1]), 0.4, L.charcoal);
	skyTube(b, t.port(['C2', cx1 - 0.6, 3, 1.8]), t.port(['C4', -3.9, -1.5, 1.8]), 0.4, L.charcoal);
}

function m1r2(c: R2Config): LabScene {
	const tree = new FrameTree().add(...r2Frames(c));
	const b = new Builder();
	buildLeft2(tree, b, c);
	buildCentre2(tree, b, c);
	buildRight2(tree, b, c);
	buildCirculation2(tree, b, c);
	return makeScene(c.id, c.title, b);
}

/** r2a: conservative fix — wide gaps, flat solar crowns, mitred V-spine, acute stair fork, calm faces. */
export const M1_R2A: R2Config = {
	id: 'ROT-th-03-m1-r2a',
	title: 'ROT · M1 local frames · r2a',
	spread: 10.2,
	pierH: 2.5,
	f1: { r: 6.0, lift: 1.2, split: 3.8 },
	kHalf: 3.2,
	c1: { pivot: [-0.9, 0.6], yaw: 20 },
	c2: { pivot: [-0.3, -1.4], yaw: -8, cells: [-6, 6, -4.5, 4.5] },
	c3Yaw: 0,
	c4: { pivot: [0.6, 0.5], yaw: -30 },
	spine: { width: 2.1, wallH: 1.0, floorT: 0.3, landZ: 1.9, landLen: 1.9, upperZ: 2.8, pad: [-4.8, -13.6], padLen: 1.4 },
	blue: { pier: [-10.6, -11.4], pierSize: 0.45, z0: 2.1, z1: 2.9, forkT: 0.55, bsDelta: 28, bsRun: 4.2 },
	looks: LOOKS_SMOOTH,
	facets: false
};

/** r2b: bolder — taller piers, stronger crown cantilevers and turns, wider sleeker spine, faceted wings. */
export const M1_R2B: R2Config = {
	id: 'ROT-th-03-m1-r2b',
	title: 'ROT · M1 local frames · r2b',
	spread: 10.6,
	pierH: 3.3,
	f1: { r: 6.0, lift: 2.0, split: 4.4 },
	kHalf: 3,
	c1: { pivot: [-1.2, 0.2], yaw: 30 },
	c2: { pivot: [-0.4, -2.3], yaw: -15, cells: [-6.4, 6.4, -4.6, 4.6] },
	c3Yaw: 7,
	c4: { pivot: [1, 0], yaw: -40 },
	spine: { width: 2.5, wallH: 0.9, floorT: 0.26, landZ: 1.5, landLen: 2.1, upperZ: 3.0, pad: [-4.9, -13.8], padLen: 1.6 },
	blue: { pier: [-10.9, -11.5], pierSize: 0.4, z0: 2.3, z1: 2.9, forkT: 0.5, bsDelta: 24, bsRun: 4.2 },
	looks: LOOKS_CONTRAST,
	facets: true
};

const calm = (color: string, amount: number, cellM: number) => look(color, { grain: { amount, cellM }, edge: true });

/** r3 looks: fine, low-contrast board-formed concrete; crisp warm timber instead of OSB noses. */
const LOOKS_CALM: Looks = {
	concrete: calm('concrete', 0.022, 0.25),
	concreteDark: calm('concrete-dark', 0.022, 0.25),
	timber: calm('timber', 0.03, 0.14),
	timberWarm: calm('timber-warm', 0.03, 0.14),
	facet: calm('timber-warm', 0.03, 0.14)
};

/** r3 (from r2b): lower orange arm docks into B3's new base mass, calmer materials, frontal crowns, lighter frames. */
export const M1_R3: R2Config = {
	...M1_R2B,
	id: 'ROT-th-03-m1-r3',
	title: 'ROT · M1 local frames · r3',
	c1: { pivot: [-1.2, 0.2], yaw: 14 },
	c2: { pivot: [-0.4, -2.3], yaw: -8, cells: [-6.4, 6.4, -5.2, 5.2] },
	c3Yaw: 4,
	c4: { pivot: [1, 0], yaw: -22 },
	looks: LOOKS_CALM,
	polish: {
		base: [-0.8, 4, -8.8, 4.5],
		dock: [-0.9, -6.8, -0.9],
		battens: { pitch: 1.2, width: 0.12 },
		c3: { baysX: 2, baysY: 1, postR: 0.06, railZ: 1 },
		f2: { deckT: 0.1, postR: 0.045 }
	}
};

export const m1Variants: Record<string, () => LabScene> = {
	'm1-r1': m1r1,
	'm1-r2a': () => m1r2(M1_R2A),
	'm1-r2b': () => m1r2(M1_R2B),
	'm1-r3': () => m1r2(M1_R3)
};
