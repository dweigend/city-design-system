import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from '../../../lab/kit';
import {
	ROT_LOOK, annulusArc, deg, drum, hopper, makeScene, openFrame, rbox, rot2, rotSteps,
	skyTube, solarRoof, uHedge, uRamp
} from './shared';

/**
 * Mechanism 3 · free placement with anchoring.
 * Bodies float freely in continuous world space (no grid, any yaw). Two post-passes then
 * make the house buildable: `solveSupports` drops every floating body onto whatever lies
 * below it (or the ground) and synthesises piers, hoppers, shafts, frames or docks;
 * `solveConnections` joins bodies through ports that live on a local face grid only.
 */

// ---------------------------------------------------------------- data model

type Face = '+x' | '-x' | '+y' | '-y' | 'bottom' | 'top';
/** u runs along the face (local +y on ±x faces, local +x on ±y faces); v runs up from z0. */
type Port = Readonly<{ id: string; face: Face; uCell: number; vCell: number }>;
type SupportMode = 'ground' | 'piers' | 'shaft' | 'hopper' | 'frame' | 'dock';
type BodyKind = 'drum' | 'mass' | 'timber' | 'crown' | 'veranda' | 'shaft';

type ShaftSpec = Readonly<{ id: string; anchor: Vec2; size: Vec2; round?: boolean; ports?: Port[] }>;
type FrameSpec = Readonly<{ margin: Vec2; storeys: number; bays: Vec2; xBrace?: boolean; railH?: number }>;
type SupportSpec = Readonly<{
	piers?: Readonly<{ at: Vec2[]; size: number }>;
	shaft?: ShaftSpec;
	hopper?: Readonly<{ top: number; bottom: number }>;
	frame?: FrameSpec;
}>;

type Trim = Readonly<{
	hedgeRing?: readonly [rIn: number, rOut: number, a0Deg: number, a1Deg: number];
	uHedge?: Readonly<{ w: number; d: number; open: 'N' | 'S' | 'E' | 'W' }>;
	/** `tone: 'timber'` turns the dark pane into a calm pale-timber door panel (R3). */
	window?: Readonly<{ face: '-y' | '+x' | '-x'; u: number; v: number; w: number; h: number; tone?: 'dark' | 'timber' }>;
	chamfer?: number;
	deck?: boolean;
	wrap?: Vec2;
	planter?: boolean;
	/** Recessed vertical glazing cut into the -y face of a timber body (R2). */
	recess?: Recess;
	/** Vertical pale-timber battens on the named faces (R2). */
	siding?: Readonly<{ pitch: number; faces: readonly ('-y' | '+x')[] }>;
	/** Fuller hedges: taller and thicker than the R1 defaults (R2). */
	hedgeH?: number;
	hedgeRim?: number;
	/** Veranda with a set-back core, crisp glass and thin decks (R2). */
	light?: boolean;
}>;

type Recess = Readonly<{ u: number; w: number; depth: number; sill: number; head: number }>;

type FreeBody = Readonly<{
	id: string;
	kind: BodyKind;
	center: Vec2;
	z0: number;
	z1: number;
	size?: Vec2;
	radius?: number;
	yawDeg: number;
	supportMode: SupportMode;
	support?: SupportSpec;
	portGridM: number;
	ports: Port[];
	trim?: Trim;
}>;

type PortRef = Readonly<{ body: string; port: string }>;
/** A point on an earlier link's span; `side` shifts it to the right of that span (R2). */
type LinkPoint = Readonly<{ link: string; t: number; side?: number }>;
/** A stair foot found from the top: `run` back along the host span, splayed to its right (R2). */
type StairFoot = Vec2 | Readonly<{ run: number; splayDeg: number }>;
type Link =
	| Readonly<{ id: string; kind: 'tube'; from: PortRef; to: PortRef; radius: number }>
	| Readonly<{
			id: string; kind: 'v-ramp'; landing: PortRef; upper: PortRef; lower: PortRef;
			width: number; wallH: number; landingDepth: number;
			/** Switchback landing: two arm widths wide, arms leave side by side with mitred walls (R2). */
			fold?: boolean;
	  }>
	| Readonly<{
			id: string; kind: 'u-ramp'; tip: Vec3; to: PortRef; width: number; wallH: number;
			pierAt: number; pierSize?: number; look: Look;
	  }>
	| Readonly<{
			id: string; kind: 'stair'; base: StairFoot; top: PortRef | LinkPoint; width: number;
			wallH: number; look: Look;
	  }>;

type Anchor = Readonly<{ p: Vec3; n: Vec3 }>;

// ---------------------------------------------------------------- looks

const smooth = { amount: 0.025, cellM: 0.5 };
const paleGrain = { amount: 0.035, cellM: 0.45 };
const L = {
	...ROT_LOOK,
	concrete: look('concrete', { grain: smooth, edge: true }),
	concreteDark: look('concrete-dark', { grain: smooth, edge: true }),
	timber: look('timber', { grain: paleGrain, edge: true }),
	timberWarm: look('timber-warm', { grain: paleGrain, edge: true })
} as const;

const PORT_GRID_M = 0.5;
const EMBED_M = 0.3;
const FLOOR_T = 0.3;
const RISER_M = 0.19;

// ---------------------------------------------------------------- free bodies

const BODIES: FreeBody[] = [
	// Left cluster: big drum D1, crown C1 on a hopper, front box B1, timber W1 in its frame, wing W2.
	{
		id: 'D1', kind: 'drum', center: [-10, 3], radius: 5.5, z0: 0, z1: 7.5, yawDeg: 0,
		supportMode: 'ground', portGridM: PORT_GRID_M, ports: [], trim: { hedgeRing: [4.3, 5.25, -35, 250] }
	},
	{
		id: 'C1', kind: 'crown', center: [-10.3, 3.6], size: [5.2, 5], z0: 9.8, z1: 12.8, yawDeg: 20,
		supportMode: 'hopper', support: { hopper: { top: 0.9, bottom: 0.46 } }, portGridM: PORT_GRID_M,
		ports: [{ id: 'east', face: '+x', uCell: -2, vCell: 3 }]
	},
	{
		id: 'B1', kind: 'mass', center: [-9, -3.8], size: [6.5, 4.5], z0: 2.5, z1: 6, yawDeg: 0,
		supportMode: 'piers', support: { piers: { at: [[-2.7, -1.75], [2.7, -1.75]], size: 0.45 } },
		portGridM: PORT_GRID_M, ports: [], trim: { uHedge: { w: 4.4, d: 3.0, open: 'S' }, window: { face: '-y', u: 2.2, v: 1.2, w: 1.3, h: 1.6 } }
	},
	{
		id: 'W1', kind: 'timber', center: [-14.2, -0.8], size: [2.4, 6], z0: 1.2, z1: 6.6, yawDeg: 35,
		supportMode: 'frame',
		support: { frame: { margin: [0.6, 0.6], storeys: 2, bays: [1, 3], xBrace: true } },
		portGridM: PORT_GRID_M, ports: []
	},
	{
		id: 'W2', kind: 'timber', center: [-4, -3.5], size: [6, 3.5], z0: 3.5, z1: 6.5, yawDeg: 10,
		supportMode: 'piers', support: { piers: { at: [[-2.6, -1.4], [2.4, -1.4], [2.4, 1.4]], size: 0.4 } },
		portGridM: PORT_GRID_M, ports: [{ id: 'east', face: '+x', uCell: 0, vCell: 6 }],
		trim: { chamfer: 0.9, deck: true, window: { face: '-y', u: -1.4, v: 0.6, w: 1.6, h: 1.8 } }
	},
	// Centre: crown C2 cantilevered on core K, rear pavilion C3 on K2, box B3, mass M3 behind D3.
	{
		id: 'C2', kind: 'crown', center: [0, 1], size: [6.5, 4.5], z0: 11, z1: 14, yawDeg: -8,
		supportMode: 'shaft',
		support: {
			shaft: {
				id: 'K', anchor: [-0.2, 1.2], size: [4, 4],
				ports: [{ id: 'front', face: '-y', uCell: -1, vCell: 7 }]
			}
		},
		portGridM: PORT_GRID_M,
		ports: [{ id: 'west', face: '-x', uCell: 1, vCell: 1 }, { id: 'east', face: '+x', uCell: 3, vCell: 2 }]
	},
	{
		id: 'C3', kind: 'crown', center: [1.5, 8], size: [7, 4.5], z0: 13.5, z1: 17, yawDeg: -5,
		supportMode: 'shaft', support: { shaft: { id: 'K2', anchor: [-0.5, 0.3], size: [3, 3] } },
		portGridM: PORT_GRID_M, ports: [], trim: { wrap: [1.0, 0.8], window: { face: '-y', u: -2.2, v: 0, w: 1.0, h: 2.2 } }
	},
	{
		id: 'B3', kind: 'mass', center: [5, 0], size: [3.6, 4], z0: 4, z1: 10, yawDeg: -15,
		supportMode: 'shaft', support: { shaft: { id: 'B3-base', anchor: [0.2, 0], size: [2.6, 2.8] } },
		portGridM: PORT_GRID_M,
		ports: [{ id: 'west-high', face: '-x', uCell: -2, vCell: 8 }, { id: 'west-low', face: '-x', uCell: -3, vCell: 0 }],
		trim: { uHedge: { w: 3.2, d: 2.6, open: 'S' }, window: { face: '-y', u: -0.4, v: 2.4, w: 1.2, h: 2.0 } }
	},
	{
		id: 'M3', kind: 'mass', center: [7, -2.6], size: [3, 2.2], z0: 0, z1: 4, yawDeg: -15,
		supportMode: 'ground', portGridM: PORT_GRID_M, ports: [{ id: 'west', face: '-x', uCell: -2, vCell: 7 }]
	},
	// Right cluster: drum D2 on its base, crown C4 docked on it, timber W3, small drum D3, veranda F2.
	{
		id: 'D2', kind: 'drum', center: [9, 4.5], radius: 4, z0: 6.5, z1: 11, yawDeg: 0,
		supportMode: 'shaft', support: { shaft: { id: 'D2-base', anchor: [0, 0.4], size: [5.4, 5.4], round: true } },
		portGridM: PORT_GRID_M, ports: [], trim: { hedgeRing: [3.1, 3.85, 0, 360] }
	},
	{
		id: 'C4', kind: 'crown', center: [9, 4.5], size: [4.2, 4.2], z0: 11, z1: 14, yawDeg: -30,
		supportMode: 'dock', portGridM: PORT_GRID_M, ports: [{ id: 'west', face: '-x', uCell: -3, vCell: 2 }],
		trim: { window: { face: '-y', u: 0.8, v: 0.3, w: 1.1, h: 2.1 } }
	},
	{
		id: 'W3', kind: 'timber', center: [9.2, -1.2], size: [4, 3], z0: 4, z1: 9, yawDeg: -30,
		supportMode: 'piers', support: { piers: { at: [[-1.7, -1.2], [1.7, -1.2], [1.7, 1.2]], size: 0.4 } },
		portGridM: PORT_GRID_M, ports: [], trim: { chamfer: 0.6, window: { face: '-y', u: -0.6, v: 1.0, w: 1.2, h: 2.6 } }
	},
	{
		id: 'D3', kind: 'drum', center: [7, -5.5], radius: 2.25, z0: 0, z1: 8, yawDeg: 0,
		supportMode: 'ground', portGridM: PORT_GRID_M, ports: [], trim: { planter: true }
	},
	{
		id: 'W4', kind: 'veranda', center: [14.6, -0.5], size: [5.2, 6], z0: 0.3, z1: 10, yawDeg: -3,
		supportMode: 'frame', support: { frame: { margin: [0, 0], storeys: 3, bays: [2, 2], railH: 1.0 } },
		portGridM: PORT_GRID_M, ports: []
	}
];

const LINKS: Link[] = [
	{ id: 'T1', kind: 'tube', from: { body: 'C1', port: 'east' }, to: { body: 'C2', port: 'west' }, radius: 0.4 },
	{ id: 'T2', kind: 'tube', from: { body: 'C2', port: 'east' }, to: { body: 'C4', port: 'west' }, radius: 0.4 },
	{
		id: 'O', kind: 'v-ramp', landing: { body: 'W2', port: 'east' }, upper: { body: 'B3', port: 'west-high' },
		lower: { body: 'M3', port: 'west' }, width: 2.2, wallH: 1.45, landingDepth: 2.4
	},
	{
		id: 'BL', kind: 'u-ramp', tip: [-8, -10.5, 1.5], to: { body: 'K', port: 'front' },
		width: 2.0, wallH: 0.9, pierAt: 0.14, look: L.cobalt
	},
	{ id: 'BS', kind: 'stair', base: [-3.2, -11.2], top: { link: 'BL', t: 0.42 }, width: 1.3, wallH: 0.8, look: L.cobalt },
	{ id: 'S', kind: 'stair', base: [1.2, -6.2], top: { body: 'B3', port: 'west-low' }, width: 1.8, wallH: 0, look: L.concrete }
];

// ---------------------------------------------------------------- geometry helpers

const yawOf = (body: FreeBody) => deg(body.yawDeg);

function toWorld(body: FreeBody, x: number, y: number): Vec2 {
	const [dx, dy] = rot2(x, y, yawOf(body));
	return [body.center[0] + dx, body.center[1] + dy];
}

function contains(body: FreeBody, [px, py]: Vec2): boolean {
	const [x, y] = rot2(px - body.center[0], py - body.center[1], -yawOf(body));
	if (body.radius !== undefined) return Math.hypot(x, y) <= body.radius;
	const [w, d] = body.size ?? [0, 0];
	return Math.abs(x) <= w / 2 && Math.abs(y) <= d / 2;
}

/** Ray-tests straight down from z0 at p: the highest lower body under p, or the ground. */
function dropTarget(bodies: readonly FreeBody[], host: FreeBody | null, p: Vec2, fromZ: number): number {
	let target = 0;
	for (const other of bodies) {
		if (other === host || other.z1 > fromZ + 1e-6) continue;
		if (contains(other, p)) target = Math.max(target, other.z1);
	}
	return target;
}

const snap = (cell: number) => Math.round(cell);

/** Snaps a port to its host's local face grid and returns the world point with its outward normal. */
function portAnchor(body: FreeBody, port: Port): Anchor {
	const u = snap(port.uCell) * body.portGridM;
	const v = snap(port.vCell) * body.portGridM;
	const z = port.face === 'bottom' ? body.z0 : port.face === 'top' ? body.z1 : body.z0 + v;
	if (body.radius !== undefined) {
		const axis = { '+x': 0, '+y': 90, '-x': 180, '-y': 270, bottom: 0, top: 0 }[port.face];
		const a = yawOf(body) + deg(axis) + u / body.radius;
		const n: Vec3 = [Math.cos(a), Math.sin(a), 0];
		return { p: [body.center[0] + n[0] * body.radius, body.center[1] + n[1] * body.radius, z], n };
	}
	const [w, d] = body.size ?? [0, 0];
	const local: Record<Face, [Vec2, Vec2]> = {
		'+x': [[w / 2, u], [1, 0]],
		'-x': [[-w / 2, u], [-1, 0]],
		'+y': [[u, d / 2], [0, 1]],
		'-y': [[u, -d / 2], [0, -1]],
		bottom: [[u, v], [0, 0]],
		top: [[u, v], [0, 0]]
	};
	const [[x, y], [nx, ny]] = local[port.face];
	const [wx, wy] = toWorld(body, x, y);
	const [mx, my] = rot2(nx, ny, yawOf(body));
	const nz = port.face === 'bottom' ? -1 : port.face === 'top' ? 1 : 0;
	return { p: [wx, wy, z], n: [mx, my, nz] };
}

const along = (a: Vec3, n: Vec3, s: number): Vec3 => [a[0] + n[0] * s, a[1] + n[1] * s, a[2] + n[2] * s];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function footprint(body: FreeBody, chamfer = 0): Vec2[] {
	const [w, d] = body.size ?? [0, 0];
	const [hw, hd] = [w / 2, d / 2];
	const c = Math.min(chamfer, hw, hd);
	const local: Vec2[] = c > 0
		? [[-hw, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c], [hw - c, hd], [-hw, hd]]
		: [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
	return local.map(([x, y]) => toWorld(body, x, y));
}

// ---------------------------------------------------------------- support solver

/** Drops every floating body onto the highest body beneath it (or the ground) and builds the support. */
function solveSupports(bodies: readonly FreeBody[], b: Builder): FreeBody[] {
	const derived: FreeBody[] = [];
	for (const body of bodies) {
		if (body.z0 <= 0 && body.supportMode !== 'frame') continue;
		const spec = body.support ?? {};
		switch (body.supportMode) {
			case 'piers':
				for (const [x, y] of spec.piers?.at ?? []) {
					const p = toWorld(body, x, y);
					const z = dropTarget(bodies, body, p, body.z0);
					if (body.z0 - z < 0.01) continue;
					rbox(b, p[0], p[1], z, body.z0, spec.piers!.size, spec.piers!.size, yawOf(body), L.concrete);
				}
				break;
			case 'hopper': {
				const z = dropTarget(bodies, body, body.center, body.z0);
				const [w, d] = body.size ?? [0, 0];
				const { top, bottom } = spec.hopper ?? { top: 0.9, bottom: 0.5 };
				hopper(b, body.center[0], body.center[1], z, body.z0, w * bottom, d * bottom, w * top, d * top, yawOf(body), L.metal);
				rbox(b, body.center[0], body.center[1], z, z + 0.25, w * bottom + 0.3, d * bottom + 0.3, yawOf(body), L.concreteDark);
				break;
			}
			case 'shaft': {
				const shaft = spec.shaft!;
				const center = toWorld(body, shaft.anchor[0], shaft.anchor[1]);
				const z = dropTarget(bodies, body, center, body.z0);
				const solved: FreeBody = {
					id: shaft.id, kind: 'shaft', center, z0: z, z1: body.z0, yawDeg: body.yawDeg,
					supportMode: 'ground', portGridM: body.portGridM, ports: shaft.ports ?? [],
					...(shaft.round ? { radius: shaft.size[0] / 2 } : { size: shaft.size })
				};
				if (shaft.round) drum(b, center[0], center[1], shaft.size[0] / 2, z, body.z0, L.concrete, 32);
				else rbox(b, center[0], center[1], z, body.z0, shaft.size[0], shaft.size[1], yawOf(body), L.concrete);
				derived.push(solved);
				break;
			}
			case 'frame': {
				const frame = spec.frame!;
				const [w, d] = body.size ?? [0, 0];
				const z = dropTarget(bodies, body, body.center, body.z0);
				openFrame(
					b, body.center[0], body.center[1], z, body.z1 + 0.3, w + 2 * frame.margin[0], d + 2 * frame.margin[1],
					yawOf(body), frame.storeys, frame.bays[0], frame.bays[1], 0.09, L.teal,
					{ xBrace: frame.xBrace, railH: frame.railH }
				);
				break;
			}
			case 'dock': {
				const z = dropTarget(bodies, body, body.center, body.z0);
				const [w, d] = body.size ?? [0, 0];
				if (body.z0 - z > 0.01) rbox(b, body.center[0], body.center[1], z, body.z0, w * 0.6, d * 0.6, yawOf(body), L.concrete);
				break;
			}
		}
	}
	return derived;
}

// ---------------------------------------------------------------- connection solver

const unit2 = ([x, y]: Vec2): Vec2 => {
	const m = Math.hypot(x, y) || 1;
	return [x / m, y / m];
};
const shift = (p: Vec3, v: Vec2, s: number): Vec3 => [p[0] + v[0] * s, p[1] + v[1] * s, p[2]];

/** Closed hexahedron from a lower and an upper ring of four corners (any winding). */
function hexa(b: Builder, bottom: readonly Vec3[], top: readonly Vec3[], l: Look) {
	let area = 0;
	for (let i = 0; i < 4; i++) {
		const [p, q] = [bottom[i], bottom[(i + 1) % 4]];
		area += p[0] * q[1] - q[0] * p[1];
	}
	const [lo, hi] = area < 0 ? [[...bottom].reverse(), [...top].reverse()] : [bottom, top];
	const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7];
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		indices.push(i, j, j + 4, i, j + 4, i + 4);
	}
	b.add({ kind: 'mesh', positions: [...lo, ...hi].flat(), indices }, l);
}

/** Vertical wall standing on the line p0 -> p1, thickened inward with mitred end faces. */
function mitredWall(b: Builder, p0: Vec3, p1: Vec3, in0: Vec2, in1: Vec2, t: number, h: number, l: Look) {
	const base = [p0, p1, shift(p1, in1, t), shift(p0, in0, t)];
	hexa(b, base, base.map(([x, y, z]): Vec3 => [x, y, z + h]), l);
}

/**
 * Switchback landing for the folded V-ramp: two arm widths wide, open toward its host wall.
 * Both arms leave its outer edge side by side; their floors and walls are mitred onto that edge,
 * so the back-to-back inner walls form one fin that splits into the V.
 */
function foldedSpine(b: Builder, land: Anchor, ends: readonly Vec3[], width: number, wallH: number, depth: number, l: Look) {
	const z = land.p[2];
	const n = unit2([land.n[0], land.n[1]]);
	const t: Vec2 = [-n[1], n[0]];
	const at = (s: number, u: number): Vec3 => shift(shift(land.p, n, s), t, u);
	const wallT = Math.min(FLOOR_T, width / 4);
	const yaw = Math.atan2(n[1], n[0]);
	const mid = at((depth - EMBED_M) / 2, 0);
	rbox(b, mid[0], mid[1], z - FLOOR_T, z, depth + EMBED_M, 2 * width, yaw, l);
	for (const sign of [-1, 1]) {
		const wall = at((depth - EMBED_M) / 2, sign * (width - wallT / 2));
		rbox(b, wall[0], wall[1], z, z + wallH, depth + EMBED_M, wallT, yaw, l);
	}
	const lateral = (p: Vec3) => (p[0] - land.p[0]) * t[0] + (p[1] - land.p[1]) * t[1];
	const sorted = [...ends].sort((a, c) => lateral(c) - lateral(a));
	sorted.forEach((end, i) => {
		const side = i === 0 ? 1 : -1;
		const inner = at(depth, 0);
		const outer = at(depth, side * width);
		const start = at(depth, side * width / 2);
		const f = unit2([end[0] - start[0], end[1] - start[1]]);
		const r: Vec2 = [f[1], -f[0]];
		const k = Math.sign(-side * (t[0] * r[0] + t[1] * r[1])) || 1;
		const innerEnd = shift(end, r, k * width / 2);
		const outerEnd = shift(end, r, -k * width / 2);
		const deck = [inner, outer, outerEnd, innerEnd];
		hexa(b, deck.map(([x, y, zz]): Vec3 => [x, y, zz - FLOOR_T]), deck, l);
		const toOuter: Vec2 = [t[0] * side, t[1] * side];
		mitredWall(b, inner, innerEnd, toOuter, [-k * r[0], -k * r[1]], wallT, wallH, l);
		mitredWall(b, outer, outerEnd, [-toOuter[0], -toOuter[1]], [k * r[0], k * r[1]], wallT, wallH, l);
	});
}

/** A stair foot is either given, or found `run` back down the host span and splayed to its right. */
function stairFoot(foot: StairFoot, top: Vec3, hostDir: Vec2): Vec2 {
	if (!('run' in foot)) return foot;
	const [dx, dy] = rot2(-hostDir[0], -hostDir[1], deg(foot.splayDeg));
	return [top[0] + dx * foot.run, top[1] + dy * foot.run];
}

function resolve(bodies: ReadonlyMap<string, FreeBody>, ref: PortRef): Anchor {
	const body = bodies.get(ref.body);
	const port = body?.ports.find((p) => p.id === ref.port);
	if (!body || !port) throw new Error(`m3: unknown port ${ref.body}.${ref.port}`);
	return portAnchor(body, port);
}

/** Reads port pairs and synthesises tubes, the folded orange V-ramp, the cobalt U-ramp and stairs. */
function solveConnections(bodies: readonly FreeBody[], links: readonly Link[], b: Builder) {
	const byId = new Map(bodies.map((body) => [body.id, body]));
	const spans = new Map<string, readonly [Vec3, Vec3]>();
	for (const link of links) {
		switch (link.kind) {
			case 'tube': {
				const a = resolve(byId, link.from);
				const c = resolve(byId, link.to);
				skyTube(b, along(a.p, a.n, -EMBED_M), along(c.p, c.n, -EMBED_M), link.radius, L.charcoal);
				for (const end of [a, c]) b.disc(along(end.p, end.n, 0.04), end.n, link.radius + 0.12, 0.08, L.charcoal);
				break;
			}
			case 'v-ramp': {
				const land = resolve(byId, link.landing);
				if (link.fold) {
					const ends = [link.upper, link.lower].map((arm) => {
						const end = resolve(byId, arm);
						return along(end.p, end.n, -EMBED_M);
					});
					foldedSpine(b, land, ends, link.width, link.wallH, link.landingDepth, L.orange);
					break;
				}
				const mid = along(land.p, land.n, link.landingDepth / 2);
				const yaw = Math.atan2(land.n[1], land.n[0]);
				rbox(b, mid[0], mid[1], mid[2] - FLOOR_T, mid[2], link.landingDepth, link.width + 0.6, yaw, L.orange);
				for (const sign of [-1, 1]) {
					const [ox, oy] = rot2(0, sign * (link.width / 2 + 0.15), yaw);
					rbox(b, mid[0] + ox, mid[1] + oy, mid[2], mid[2] + link.wallH, link.landingDepth, 0.3, yaw, L.orange);
				}
				const [fx, fy] = rot2(link.landingDepth / 2 - 0.15, 0, yaw);
				rbox(b, mid[0] + fx, mid[1] + fy, mid[2] - FLOOR_T, mid[2] - FLOOR_T + 0.01, 0.3, link.width, yaw, L.orange);
				for (const arm of [link.upper, link.lower]) {
					const end = resolve(byId, arm);
					uRamp(b, mid, along(end.p, end.n, -EMBED_M), link.width, link.wallH, FLOOR_T, L.orange);
				}
				break;
			}
			case 'u-ramp': {
				const end = resolve(byId, link.to);
				const to = along(end.p, end.n, -EMBED_M);
				uRamp(b, link.tip, to, link.width, link.wallH, FLOOR_T, link.look);
				spans.set(link.id, [link.tip, to]);
				const foot = lerp(link.tip, to, link.pierAt);
				const z = dropTarget(bodies, null, [foot[0], foot[1]], foot[2]);
				const pier = link.pierSize ?? 0.55;
				rbox(b, foot[0], foot[1], z, foot[2] - FLOOR_T, pier, pier, 0, L.concrete);
				break;
			}
			case 'stair': {
				let top: Vec3;
				let hostDir: Vec2 = [1, 0];
				if ('link' in link.top) {
					const span = spans.get(link.top.link);
					if (!span) throw new Error(`m3: stair ${link.id} needs ${link.top.link} first`);
					top = lerp(span[0], span[1], link.top.t);
					hostDir = unit2([span[1][0] - span[0][0], span[1][1] - span[0][1]]);
					const side = link.top.side ?? 0;
					top = [top[0] + hostDir[1] * side, top[1] - hostDir[0] * side, top[2]];
				} else top = resolve(byId, link.top).p;
				const base = stairFoot(link.base, top, hostDir);
				const dx = top[0] - base[0];
				const dy = top[1] - base[1];
				const yaw = Math.atan2(dy, dx);
				const [lx, ly] = rot2(0, link.width / 2, yaw);
				const start: Vec3 = [base[0] - lx, base[1] - ly, 0];
				const count = Math.max(2, Math.ceil(top[2] / RISER_M));
				rotSteps(b, start, yaw, Math.hypot(dx, dy), top[2], link.width, count, link.look, { thickness: 0.28, wallH: link.wallH });
				break;
			}
		}
	}
}

// ---------------------------------------------------------------- body rendering

function windowPanel(b: Builder, body: FreeBody) {
	const win = body.trim?.window;
	if (!win || !body.size) return;
	const [w, d] = body.size;
	const yaw = yawOf(body);
	const [x, y, pw, pd] = win.face === '-y'
		? [win.u, -d / 2 - 0.03, win.w, 0.1]
		: [(win.face === '+x' ? 1 : -1) * (w / 2 + 0.03), win.u, 0.1, win.w];
	const [cx, cy] = toWorld(body, x, y);
	rbox(b, cx, cy, body.z0 + win.v, body.z0 + win.v + win.h, pw, pd, yaw, win.tone === 'timber' ? L.timber : L.solarTrim);
}

function drawDrum(b: Builder, body: FreeBody) {
	const [cx, cy] = body.center;
	const r = body.radius ?? 1;
	drum(b, cx, cy, r, body.z0, body.z1, L.concrete, 40);
	const ring = body.trim?.hedgeRing;
	if (ring) {
		const h = body.trim?.hedgeH ?? 0.9;
		drum(b, cx, cy, ring[1], body.z1, body.z1 + 0.06, L.hedgeDark, 40);
		annulusArc(b, cx, cy, ring[0], ring[1], body.z1, body.z1 + h, deg(ring[2]), deg(ring[3]), L.hedge, 24);
		const rim = body.trim?.hedgeRim;
		if (rim) annulusArc(b, cx, cy, ring[0] - rim, ring[0], body.z1, body.z1 + h * 0.7, deg(ring[2]), deg(ring[3]), L.hedge, 24);
	}
	if (body.trim?.planter) {
		rbox(b, cx - 0.2, cy, body.z1, body.z1 + 0.5, 2.2, 1.6, 0, L.timberWarm);
		rbox(b, cx - 0.2, cy, body.z1 + 0.5, body.z1 + 1.2, 2.0, 1.4, 0, L.hedge);
	}
}

function drawMass(b: Builder, body: FreeBody) {
	b.prism(footprint(body), body.z0, body.z1, L.concrete);
	windowPanel(b, body);
	const hedge = body.trim?.uHedge;
	if (hedge) {
		rbox(b, body.center[0], body.center[1], body.z1, body.z1 + 0.35, hedge.w + 0.3, hedge.d + 0.3, yawOf(body), L.timberWarm);
		const hedgeH = body.trim?.hedgeH;
		const top = hedgeH === undefined ? body.z1 + 1.15 : body.z1 + 0.35 + hedgeH;
		uHedge(b, body.center[0], body.center[1], hedge.w, hedge.d, body.z1 + 0.35, top, yawOf(body), body.trim?.hedgeRim ?? 0.6, hedge.open, L.hedge);
	}
}

/** Timber shell with a full-depth notch in its -y face, glazed at the back of a clean reveal. */
function drawRecessedShell(b: Builder, body: FreeBody, r: Recess) {
	const [w, d] = body.size ?? [0, 0];
	const [hw, hd] = [w / 2, d / 2];
	const c = Math.min(body.trim?.chamfer ?? 0, hw, hd);
	const shell = footprint(body, c);
	const [zs, zh] = [body.z0 + r.sill, body.z1 - r.head];
	b.prism(shell, body.z0, zs, L.timber);
	b.prism(shell, zh, body.z1, L.timber);
	const [u0, u1, back] = [r.u - r.w / 2, r.u + r.w / 2, -hd + r.depth];
	const right: Vec2[] = c > 0
		? [[u1, -hd], [hw - c, -hd], [hw, -hd + c], [hw, hd - c], [hw - c, hd], [u1, hd]]
		: [[u1, -hd], [hw, -hd], [hw, hd], [u1, hd]];
	const parts: Vec2[][] = [[[-hw, -hd], [u0, -hd], [u0, hd], [-hw, hd]], [[u0, back], [u1, back], [u1, hd], [u0, hd]], right];
	for (const part of parts) b.prism(part.map(([x, y]) => toWorld(body, x, y)), zs, zh, L.timber);
	const yaw = yawOf(body);
	const pane = (y: number, pw: number, pd: number, l: Look) => {
		const [x0, y0] = toWorld(body, r.u, y);
		rbox(b, x0, y0, zs, zh, pw, pd, yaw, l);
	};
	pane(back - 0.03, r.w, 0.06, L.charcoal);
	pane(-hd + 0.15, r.w - 0.04, 0.04, L.glass);
	pane(-hd + 0.15, 0.05, 0.07, L.charcoal);
}

/** Slim vertical battens give the pale timber its rhythm; they skip chamfers and the recess. */
function drawSiding(b: Builder, body: FreeBody) {
	const siding = body.trim?.siding;
	if (!siding || !body.size) return;
	const [hw, hd] = [body.size[0] / 2, body.size[1] / 2];
	const c = body.trim?.chamfer ?? 0;
	const recess = body.trim?.recess;
	const [z0, z1] = [body.z0 + 0.12, body.z1 - 0.12];
	const batten = (x: number, y: number, along: boolean) => {
		const [px, py] = toWorld(body, x, y);
		rbox(b, px, py, z0, z1, along ? 0.07 : 0.06, along ? 0.06 : 0.07, yawOf(body), L.timberWarm);
	};
	const ticks = (from: number, to: number) =>
		Array.from({ length: Math.max(0, Math.floor((to - from) / siding.pitch)) }, (_, i) => from + (i + 0.5) * siding.pitch);
	for (const face of siding.faces) {
		if (face === '-y') {
			for (const x of ticks(-hw, hw - c - 0.1)) {
				if (recess && Math.abs(x - recess.u) < recess.w / 2 + 0.08) continue;
				batten(x, -hd, true);
			}
		} else for (const y of ticks(-hd + c + 0.1, hd - c - 0.1)) batten(hw, y, false);
	}
}

function drawTimber(b: Builder, body: FreeBody) {
	const recess = body.trim?.recess;
	if (recess) drawRecessedShell(b, body, recess);
	else b.prism(footprint(body, body.trim?.chamfer), body.z0, body.z1, L.timber);
	windowPanel(b, body);
	drawSiding(b, body);
	if (!body.trim?.deck) return;
	b.prism(footprint(body, body.trim.chamfer), body.z1, body.z1 + 0.12, L.timberWarm);
	const [w, d] = body.size ?? [0, 0];
	const z = body.z1 + 1.0;
	const rail = (a: Vec2, c: Vec2) => {
		const p = toWorld(body, a[0], a[1]);
		const q = toWorld(body, c[0], c[1]);
		b.rod([p[0], p[1], z], [q[0], q[1], z], 0.035, L.charcoal, 6);
	};
	rail([-w / 2, -d / 2 + 0.1], [w / 2 - 1, -d / 2 + 0.1]);
	rail([-w / 2 + 0.1, -d / 2], [-w / 2 + 0.1, d / 2]);
	for (const x of [-w / 2 + 0.1, -w / 4, 0, w / 4]) {
		const p = toWorld(body, x, -d / 2 + 0.1);
		b.rod([p[0], p[1], body.z1 + 0.12], [p[0], p[1], z], 0.03, L.charcoal, 6);
	}
}

function drawCrown(b: Builder, body: FreeBody) {
	const [w, d] = body.size ?? [0, 0];
	const [cx, cy] = body.center;
	const yaw = yawOf(body);
	rbox(b, cx, cy, body.z0, body.z1, w, d, yaw, L.white);
	solarRoof(b, cx, cy, body.z1, w, d, yaw, 0);
	windowPanel(b, body);
	const wrap = body.trim?.wrap;
	if (wrap) {
		openFrame(b, cx, cy, body.z0 - 0.4, body.z1 + 0.2, w + 2 * wrap[0], d + 2 * wrap[1], yaw, 1, 3, 2, 0.08, L.teal);
		const [gx, gy] = toWorld(body, w / 2 + wrap[0] / 2, 0);
		rbox(b, gx, gy, body.z0 - 0.4, body.z0 - 0.25, wrap[0], d, yaw, L.timberWarm);
		rbox(b, gx, gy, body.z0 - 0.25, body.z0 + 0.8, wrap[0] * 0.9, d * 0.9, yaw, L.glass);
	}
}

/** Lighter R2 veranda: a set-back timber core, a crisp glass room, thin decks and a low planter. */
function drawLightVeranda(b: Builder, body: FreeBody) {
	const [w, d] = body.size ?? [0, 0];
	const yaw = yawOf(body);
	const storey = (body.z1 - body.z0) / 3;
	const at = (x: number, y: number) => toWorld(body, x, y);
	const [tx, ty] = at(-w / 4, d / 4 + 0.2);
	rbox(b, tx, ty, body.z0, body.z0 + 2 * storey - 0.3, w / 2 - 0.7, d / 2 - 0.8, yaw, L.timber);
	const [gx, gy] = at(w / 8, d / 5);
	rbox(b, gx, gy, body.z0 + storey, body.z0 + 3 * storey - 0.3, w * 0.5, d * 0.45, yaw, L.glass);
	for (let level = 0; level < 3; level++) {
		const [fx, fy] = at(0, 0);
		const z = body.z0 + level * storey;
		rbox(b, fx, fy, z - 0.26, z - 0.2, w - 0.2, d - 0.2, yaw, L.timberWarm);
	}
	const [px, py] = at(0, -d / 2 + 0.4);
	const deck = body.z0 + storey - 0.2;
	rbox(b, px, py, deck, deck + 0.35, w - 1.2, 0.5, yaw, L.timberWarm);
	rbox(b, px, py, deck + 0.35, deck + 0.8, w - 1.4, 0.38, yaw, L.hedge);
}

/** Light veranda: timber core, glass room, thin decks come from the frame, a low hedge trough. */
function drawVeranda(b: Builder, body: FreeBody) {
	if (body.trim?.light) return drawLightVeranda(b, body);
	const [w, d] = body.size ?? [0, 0];
	const yaw = yawOf(body);
	const storey = (body.z1 - body.z0) / 3;
	const at = (x: number, y: number) => toWorld(body, x, y);
	const [tx, ty] = at(-w / 4, d / 4);
	rbox(b, tx, ty, body.z0, body.z0 + 2 * storey - 0.2, w / 2 - 0.2, d / 2 - 0.2, yaw, L.timber);
	const [gx, gy] = at(w / 4, d / 6);
	rbox(b, gx, gy, body.z0 + storey, body.z0 + 3 * storey - 0.2, w / 2 - 0.3, d * 0.6, yaw, L.glass);
	const [px, py] = at(0, -d / 2 + 0.45);
	const deck = body.z0 + storey;
	rbox(b, px, py, deck, deck + 0.45, w - 0.8, 0.6, yaw, L.timberWarm);
	rbox(b, px, py, deck + 0.45, deck + 0.95, w - 1.0, 0.45, yaw, L.hedge);
	for (let level = 0; level < 3; level++) {
		const [fx, fy] = at(0, 0);
		const z = body.z0 + level * storey;
		rbox(b, fx, fy, z - 0.3, z - 0.22, w - 0.1, d - 0.1, yaw, L.timberWarm);
	}
}

function drawBody(b: Builder, body: FreeBody) {
	const draw = { drum: drawDrum, mass: drawMass, timber: drawTimber, crown: drawCrown, veranda: drawVeranda, shaft: () => {} };
	draw[body.kind](b, body);
}

// ---------------------------------------------------------------- variants

function buildScene(id: string, title: string, bodies: readonly FreeBody[], links: readonly Link[]): LabScene {
	const b = new Builder();
	for (const body of bodies) drawBody(b, body);
	const derived = solveSupports(bodies, b);
	solveConnections([...bodies, ...derived], links, b);
	return makeScene(id, title, b);
}

function buildR1(): LabScene {
	return buildScene('m3-r1', 'M3 · free placement with anchoring · R1', BODIES, LINKS);
}

type BodyPatch = Partial<Omit<FreeBody, 'id'>>;

const patchBodies = (bodies: readonly FreeBody[], patches: Readonly<Record<string, BodyPatch>>): FreeBody[] =>
	bodies.map((body) => ({ ...body, ...patches[body.id] }));

const trimOf = (id: string): Trim => BODIES.find((body) => body.id === id)?.trim ?? {};

/** W2 corner glazing sits right of the B1 edge; battens run on its front and landing face. */
const W2_RECESS: Recess = { u: -0.55, w: 1.2, depth: 0.6, sill: 0.3, head: 0.35 };

/** R2a · surgical: the wide, deep-walled folded spine, a long BL with a tight BS, a recessed stair. */
const R2A_PATCH: Record<string, BodyPatch> = {
	B1: { trim: { uHedge: trimOf('B1').uHedge } },
	W2: {
		center: [-4.6, -3.6],
		trim: { chamfer: 0.9, deck: true, recess: W2_RECESS, siding: { pitch: 0.34, faces: ['-y', '+x'] } }
	},
	B3: {
		center: [5.5, 0.5],
		ports: [{ id: 'west-high', face: '-x', uCell: -1, vCell: 8 }, { id: 'west-low', face: '-x', uCell: -3, vCell: 0 }]
	},
	M3: { size: [3, 3.2], z1: 4.6, ports: [{ id: 'west', face: '-x', uCell: 0, vCell: 6 }] },
	D3: { center: [7.4, -6] },
	W3: { trim: { ...trimOf('W3'), siding: { pitch: 0.34, faces: ['-y', '+x'] } } },
	W4: { trim: { light: true } },
	C2: {
		support: {
			shaft: { id: 'K', anchor: [-0.2, 1.6], size: [3.6, 3.6], ports: [{ id: 'front', face: '-y', uCell: -1, vCell: 6 }] }
		}
	}
};

type SpineSpec = Readonly<{ width: number; wallH: number; depth: number }>;

function r2Links(spine: SpineSpec): Link[] {
	const [t1, t2] = LINKS;
	return [
		t1,
		t2,
		{
			id: 'O', kind: 'v-ramp', landing: { body: 'W2', port: 'east' }, upper: { body: 'B3', port: 'west-high' },
			lower: { body: 'M3', port: 'west' }, width: spine.width, wallH: spine.wallH, landingDepth: spine.depth, fold: true
		},
		{
			id: 'BL', kind: 'u-ramp', tip: [-8.9, -11.9, 1.7], to: { body: 'K', port: 'front' },
			width: 2.2, wallH: 0.9, pierAt: 0.1, pierSize: 0.42, look: L.cobalt
		},
		{
			id: 'BS', kind: 'stair', base: { run: 3.2, splayDeg: 8 }, top: { link: 'BL', t: 0.45, side: 1.83 },
			width: 1.3, wallH: 0.8, look: L.cobalt
		},
		{ id: 'S', kind: 'stair', base: [1.4, -4.6], top: { body: 'B3', port: 'west-low' }, width: 1.8, wallH: 0, look: L.concrete }
	];
}

const R2A_BODIES = patchBodies(BODIES, R2A_PATCH);

function buildR2a(): LabScene {
	const links = r2Links({ width: 2.7, wallH: 1.55, depth: 1.8 });
	return buildScene('m3-r2a', 'M3 · free placement with anchoring · R2a', R2A_BODIES, links);
}

/** R2b · bolder massing: a wider centre gap with longer tubes, a sleek K, fuller crowns and hedges. */
const FULL_HEDGE = { hedgeH: 1.2, hedgeRim: 0.8 } as const;
const R2B_PATCH: Record<string, BodyPatch> = {
	D1: { trim: { ...trimOf('D1'), ...FULL_HEDGE } },
	C1: { center: [-10.8, 3.6], size: [5.8, 5.4], z1: 13.1 },
	B1: { trim: { uHedge: trimOf('B1').uHedge, ...FULL_HEDGE } },
	W2: {
		...R2A_PATCH.W2,
		trim: { chamfer: 0.9, deck: true, recess: W2_RECESS, siding: { pitch: 0.27, faces: ['-y', '+x'] } }
	},
	C2: {
		center: [0, 1.2], size: [6.8, 5.4], z0: 11.5, z1: 14.8,
		support: {
			shaft: { id: 'K', anchor: [-0.2, 1.4], size: [3, 3], ports: [{ id: 'front', face: '-y', uCell: -1, vCell: 6 }] }
		},
		ports: [{ id: 'west', face: '-x', uCell: 1, vCell: 0 }, { id: 'east', face: '+x', uCell: 3, vCell: 2 }]
	},
	B3: { ...R2A_PATCH.B3, trim: { ...trimOf('B3'), ...FULL_HEDGE } },
	D2: { center: [9.4, 4.8], trim: { ...trimOf('D2'), ...FULL_HEDGE } },
	C4: { center: [9.4, 4.8] },
	W3: {
		trim: {
			chamfer: 0.6, recess: { u: -0.6, w: 1.0, depth: 0.5, sill: 0.4, head: 0.4 },
			siding: { pitch: 0.27, faces: ['-y', '+x'] }
		}
	}
};

const R2B_BODIES = patchBodies(BODIES, { ...R2A_PATCH, ...R2B_PATCH });

function buildR2b(): LabScene {
	const links = r2Links({ width: 3.0, wallH: 1.7, depth: 2.0 });
	return buildScene('m3-r2b', 'M3 · free placement with anchoring · R2b', R2B_BODIES, links);
}

/**
 * R3 · final polish of R2b: BL becomes a long, shallow cobalt channel that leaves a port on the
 * right half of K's front and shoots far forward-left past a raised B1 and re-piered W2 onto one
 * slender tip pier; BS hugs its right flank; S retreats under the lower orange arm.
 */
const R3_PATCH: Record<string, BodyPatch> = {
	B1: {
		z0: 3.3, z1: 6.8,
		support: { piers: { at: [[-2.7, -1.75], [1.4, -1.75]], size: 0.45 } }
	},
	W2: {
		...R2B_PATCH.W2,
		z0: 3.6, z1: 6.6,
		support: { piers: { at: [[-2.6, -1.4], [2.4, -1.4], [0.2, 1.4]], size: 0.4 } }
	},
	C2: {
		...R2B_PATCH.C2,
		support: {
			shaft: { id: 'K', anchor: [-0.2, 1.4], size: [3, 3], ports: [{ id: 'front', face: '-y', uCell: 2, vCell: 6 }] }
		}
	},
	C3: { trim: { ...trimOf('C3'), window: { face: '-y', u: -2.2, v: 0, w: 0.8, h: 2.1, tone: 'timber' } } }
};

const R3_BODIES = patchBodies(BODIES, { ...R2A_PATCH, ...R2B_PATCH, ...R3_PATCH });

const BL_R3_WIDTH = 2.0;
const BS_R3_WIDTH = 1.3;
const R3_LINKS: Readonly<Record<string, Link>> = {
	BL: {
		id: 'BL', kind: 'u-ramp', tip: [-10.6, -12.0, 1.7], to: { body: 'K', port: 'front' },
		width: BL_R3_WIDTH, wallH: 0.85, pierAt: 0.06, pierSize: 0.4, look: L.cobalt
	},
	// Side = both half-widths less half a wall, so BS's inner wall merges into BL's outer wall.
	BS: {
		id: 'BS', kind: 'stair', base: { run: 2.9, splayDeg: 3 },
		top: { link: 'BL', t: 0.38, side: (BL_R3_WIDTH + BS_R3_WIDTH) / 2 - 0.15 },
		width: BS_R3_WIDTH, wallH: 0.8, look: L.cobalt
	},
	S: { id: 'S', kind: 'stair', base: [0.4, -3.1], top: { body: 'B3', port: 'west-low' }, width: 1.8, wallH: 0, look: L.concreteDark }
};

function buildR3(): LabScene {
	const links = r2Links({ width: 3.0, wallH: 1.7, depth: 2.0 }).map((link) => R3_LINKS[link.id] ?? link);
	return buildScene('m3-r3', 'M3 · free placement with anchoring · R3', R3_BODIES, links);
}

export const m3Variants: Record<string, () => LabScene> = {
	'm3-r1': buildR1,
	'm3-r2a': buildR2a,
	'm3-r2b': buildR2b,
	'm3-r3': buildR3
};
