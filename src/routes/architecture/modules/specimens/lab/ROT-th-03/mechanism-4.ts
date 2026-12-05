import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from '../../../lab/kit';
import {
	ROT_DIMS, ROT_LOOK, annulusArc, deg, drum, hopper, makeScene, openFrame, pier,
	rbox, rot2, rotSteps, skyTube, solarRoof, uHedge, uRamp
} from './shared';

/*
 * Mechanism 4 · wild variant: dual-vortex twist field + force relaxation.
 * 1. Bodies start compressed around coarse cluster seeds; springs hold each satellite at its
 *    clearance from the host, soft repulsion between bodies whose height bands overlap opens
 *    the air gaps (relaxCluster).
 * 2. The relaxed hosts D1, D2 and K become the centres of a continuous yaw field: a CCW vortex
 *    on D1, a CW vortex on D2, calm around K and a vertical twist gradient (makeTwistField).
 * 3. Every volume samples its yaw at (cx, cy, zMid) plus a discrete role phase (0 or 90°).
 * 4. Connectors (sky-tubes, orange V-ramp, cobalt ramp and stair) are solved from the relaxed
 *    positions and field-sampled yaws.
 */

// ── settings ──────────────────────────────────────────────────────────────────────────────

export type FieldConfig = Readonly<{
	left: { strength: number; sigma: number };
	right: { strength: number; sigma: number };
	calm: { amount: number; sigma: number; bias: number };
	twist: { zRef: number; rate: number };
	/** Radial damping of the swirl with distance from K: 1 − amount·smoothstep(r0, r0 + width, r). */
	edge?: { r0: number; width: number; amount: number };
}>;

const FIELD: FieldConfig = {
	left: { strength: deg(30), sigma: 7 },
	right: { strength: deg(-30), sigma: 6.5 },
	calm: { amount: 0.85, sigma: 3.2, bias: deg(-4) },
	twist: { zRef: 6, rate: deg(-0.6) }
};

export type RelaxConfig = Readonly<{
	steps: number; dt: number; springK: number; hostSpringK: number; repulsionK: number; maxMove: number; seedShrink: number;
}>;

const RELAX: RelaxConfig = { steps: 28, dt: 0.45, springK: 1, hostSpringK: 0.8, repulsionK: 1.6, maxMove: 0.5, seedShrink: 0.6 };

const PHASE = { radial: 0, tangential: deg(90) } as const;
type Role = keyof typeof PHASE;

const SMOOTH = { amount: 0.025, cellM: 0.5 };
const M = {
	...ROT_LOOK,
	concrete: look('concrete', { grain: SMOOTH }),
	concreteDark: look('concrete-dark', { grain: SMOOTH }),
	timber: look('timber', { grain: { amount: 0.03, cellM: 0.45 } }),
	timberWarm: look('timber-warm', { grain: { amount: 0.03, cellM: 0.45 } }),
	window: look('dark', { edge: false })
} as const;

const ORANGE = { width: 2.4, wallH: 1.45, floorT: 0.35, landing: [2.8, 3.2], landingZ: 5.5, upZ: 8.5, downZ: 2.6, dockClear: 1.5 } as const;
const COBALT = { width: 1.7, wallH: 0.75, floorT: 0.3, footZ: 1.5, topZ: 3.5, stairWidth: 1.2, stairSlope: 0.7, footDrop: 7.4, joint: 0.62 } as const;
type TubeConfig = Readonly<{ r: number; t1Z: number; t2Z: number }>;
const TUBE: TubeConfig = { r: 0.4, t1Z: 11.8, t2Z: 12.5 };

// ── bodies (coarse seeds: bearing in degrees CCW from +X, rest = clearance from host) ────

type BodyId =
	| 'K' | 'D1' | 'D2' | 'K2' | 'D3'
	| 'B1' | 'W1' | 'W2' | 'B3' | 'W3' | 'F2'
	| 'C1' | 'C2' | 'C3' | 'C4';

type BodySpec = Readonly<{
	id: BodyId; host?: BodyId; bearing?: number; rest?: number;
	w: number; d: number; z0: number; z1: number; mass: number; halfGap: number; role: Role;
}>;

const { radii } = ROT_DIMS;
const BODIES: readonly BodySpec[] = [
	{ id: 'K', w: 4, d: 4, z0: 0, z1: 11, mass: 8, halfGap: 0.5, role: 'radial' },
	{ id: 'D1', host: 'K', bearing: 173.7, rest: 9.6, w: radii.D1 * 2, d: radii.D1 * 2, z0: 0, z1: 7.5, mass: 4, halfGap: 0.6, role: 'radial' },
	{ id: 'D2', host: 'K', bearing: 12.5, rest: 9.4, w: radii.D2 * 2, d: radii.D2 * 2, z0: 0, z1: 11, mass: 4, halfGap: 0.6, role: 'radial' },
	{ id: 'K2', host: 'K', bearing: 74.7, rest: 5.7, w: 3, d: 3, z0: 0, z1: 14.3, mass: 4, halfGap: 0.4, role: 'radial' },
	{ id: 'D3', host: 'D2', bearing: 257.5, rest: 9.2, w: radii.D3 * 2, d: radii.D3 * 2, z0: 0, z1: 8, mass: 2, halfGap: 0.5, role: 'radial' },
	{ id: 'B1', host: 'D1', bearing: -85.6, rest: 6.5, w: 6.5, d: 4.5, z0: 2.5, z1: 6, mass: 1, halfGap: 0.5, role: 'radial' },
	{ id: 'W1', host: 'D1', bearing: 211, rest: 5.8, w: 9, d: 4, z0: 0, z1: 7.5, mass: 1, halfGap: 0.4, role: 'tangential' },
	{ id: 'W2', host: 'K', bearing: 239, rest: 5.8, w: 6, d: 3.5, z0: 2.5, z1: 5.5, mass: 1, halfGap: 0.5, role: 'radial' },
	{ id: 'B3', host: 'K', bearing: -29, rest: 5.2, w: 4, d: 4.5, z0: 5, z1: 10.5, mass: 1, halfGap: 0.5, role: 'radial' },
	{ id: 'W3', host: 'D2', bearing: 264, rest: 5, w: 5, d: 3.5, z0: 4, z1: 9, mass: 1, halfGap: 0.4, role: 'radial' },
	{ id: 'F2', host: 'D2', bearing: -48, rest: 6.7, w: 6, d: 6, z0: 0, z1: 10, mass: 1, halfGap: 0.4, role: 'radial' },
	{ id: 'C1', host: 'D1', bearing: 26.6, rest: 1.1, w: 5.5, d: 5, z0: 7.5, z1: 12.5, mass: 1, halfGap: 0.8, role: 'radial' },
	{ id: 'C2', host: 'K', bearing: 251.6, rest: 1.6, w: 7, d: 5, z0: 11, z1: 14, mass: 1, halfGap: 0.8, role: 'radial' },
	{ id: 'C3', host: 'K2', bearing: 90, rest: 0, w: 7, d: 4.5, z0: 14.3, z1: 17.3, mass: 1, halfGap: 0.8, role: 'radial' },
	{ id: 'C4', host: 'D2', bearing: 90, rest: 0.4, w: 4.2, d: 4.2, z0: 11, z1: 14, mass: 1, halfGap: 0.8, role: 'radial' }
];

// ── relaxation ────────────────────────────────────────────────────────────────────────────

export type RelaxNode = {
	id: string; x: number; y: number; r: number; z0: number; z1: number;
	mass: number; halfGap: number; pinned: boolean;
};
export type Spring = Readonly<{ a: string; b: string; rest: number; k: number }>;
type Force = Map<string, [number, number]>;

function addPair(force: Force, a: RelaxNode, b: RelaxNode, magnitude: number) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const d = Math.hypot(dx, dy);
	const [ux, uy] = d > 1e-6 ? [dx / d, dy / d] : [1, 0];
	const fa = force.get(a.id)!;
	const fb = force.get(b.id)!;
	fa[0] += ux * magnitude; fa[1] += uy * magnitude;
	fb[0] -= ux * magnitude; fb[1] -= uy * magnitude;
}

const bandsOverlap = (a: RelaxNode, b: RelaxNode) => a.z0 < b.z1 && b.z0 < a.z1;

function springForces(force: Force, index: Map<string, RelaxNode>, springs: readonly Spring[]) {
	for (const s of springs) {
		const a = index.get(s.a)!;
		const b = index.get(s.b)!;
		addPair(force, a, b, s.k * (Math.hypot(b.x - a.x, b.y - a.y) - s.rest));
	}
}

function repulsionForces(force: Force, nodes: readonly RelaxNode[], linked: Set<string>, k: number) {
	for (let i = 0; i < nodes.length; i++)
		for (let j = i + 1; j < nodes.length; j++) {
			const [a, b] = [nodes[i], nodes[j]];
			if (linked.has(`${a.id}|${b.id}`) || !bandsOverlap(a, b)) continue;
			const overlap = a.r + b.r + a.halfGap + b.halfGap - Math.hypot(b.x - a.x, b.y - a.y);
			if (overlap > 0) addPair(force, a, b, -k * overlap);
		}
}

/** Deterministic spring + soft-collision relaxation in plan; returns the moved nodes by id. */
export function relaxCluster(
	nodes: RelaxNode[], springs: readonly Spring[], steps: number = RELAX.steps, cfg: RelaxConfig = RELAX
) {
	const index = new Map(nodes.map((n): [string, RelaxNode] => [n.id, n]));
	const linked = new Set(springs.flatMap((s) => [`${s.a}|${s.b}`, `${s.b}|${s.a}`]));
	for (let step = 0; step < steps; step++) {
		const force: Force = new Map(nodes.map((n): [string, [number, number]] => [n.id, [0, 0]]));
		springForces(force, index, springs);
		repulsionForces(force, nodes, linked, cfg.repulsionK);
		for (const n of nodes) {
			if (n.pinned) continue;
			const [fx, fy] = force.get(n.id)!;
			const move = Math.hypot(fx, fy) * cfg.dt / n.mass;
			const clamp = move > cfg.maxMove ? cfg.maxMove / move : 1;
			n.x += fx * cfg.dt / n.mass * clamp;
			n.y += fy * cfg.dt / n.mass * clamp;
		}
	}
	return index;
}

function seedNodes(specs: readonly BodySpec[], cfg: RelaxConfig): { nodes: RelaxNode[]; springs: Spring[] } {
	const nodes: RelaxNode[] = [];
	const springs: Spring[] = [];
	const at = new Map<string, RelaxNode>();
	for (const s of specs) {
		const host = s.host ? at.get(s.host)! : undefined;
		const [ox, oy] = host ? rot2(cfg.seedShrink * (s.rest ?? 0), 0, deg(s.bearing ?? 0)) : [0, 0];
		const [kx, ky] = ROT_DIMS.centres.K;
		const node: RelaxNode = {
			id: s.id, x: host ? host.x + ox : kx, y: host ? host.y + oy : ky,
			r: (s.w + s.d) / 4, z0: s.z0, z1: s.z1, mass: s.mass, halfGap: s.halfGap, pinned: !host
		};
		nodes.push(node);
		at.set(s.id, node);
		if (host) {
			const k = s.mass > 1 ? cfg.hostSpringK : cfg.springK;
			springs.push({ a: host.id, b: s.id, rest: s.rest ?? 0, k });
		}
	}
	return { nodes, springs };
}

// ── twist field ───────────────────────────────────────────────────────────────────────────

export type YawField = (x: number, y: number, z: number) => number;

const gauss = (x: number, y: number, [cx, cy]: Vec2, sigma: number) =>
	Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sigma * sigma));

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** Outer-edge damping of the swirl; 1 inside r0, falling to 1 − amount beyond r0 + width. */
function edgeDamping(x: number, y: number, [kx, ky]: Vec2, edge: FieldConfig['edge']) {
	return edge ? 1 - edge.amount * smoothstep(edge.r0, edge.r0 + edge.width, Math.hypot(x - kx, y - ky)) : 1;
}

/**
 * yaw(x,y,z) = (1 − a·gK)·e(r)·(s₁·g₁ + s₂·g₂) + a·gK·bias + rate·(z − zRef),
 * gᵢ = exp(−|p − cᵢ|² / 2σᵢ²) around the relaxed D1 (CCW), D2 (CW) and K (calm),
 * e(r) = optional radial damping with distance r from K.
 */
export function makeTwistField(d1: Vec2, d2: Vec2, k: Vec2, cfg: FieldConfig = FIELD): YawField {
	const { left, right, calm, twist, edge } = cfg;
	return function sampleFieldYaw(x, y, z) {
		const swirl = left.strength * gauss(x, y, d1, left.sigma) + right.strength * gauss(x, y, d2, right.sigma);
		const c = calm.amount * gauss(x, y, k, calm.sigma);
		return (1 - c) * swirl * edgeDamping(x, y, k, edge) + c * calm.bias + twist.rate * (z - twist.zRef);
	};
}

// ── layout ────────────────────────────────────────────────────────────────────────────────

type Placed = Readonly<{ x: number; y: number; z0: number; z1: number; w: number; d: number; yaw: number }>;
export type M4Layout = Readonly<{ bodies: Record<BodyId, Placed>; field: YawField }>;

export type M4Config = Readonly<{
	field: FieldConfig;
	relax: RelaxConfig;
	/** Per-body overrides of the coarse seed (rest length, bearing, size, height band). */
	bodies?: Partial<Record<BodyId, Partial<Omit<BodySpec, 'id' | 'host'>>>>;
	/** Extra springs that triangulate a body between two clusters (rest = plan distance). */
	links?: readonly Spring[];
}>;

const M4_R1: M4Config = { field: FIELD, relax: RELAX };

export function layoutM4(cfg: M4Config = M4_R1): M4Layout {
	const specs = BODIES.map((s): BodySpec => ({ ...s, ...cfg.bodies?.[s.id] }));
	const { nodes, springs } = seedNodes(specs, cfg.relax);
	const index = relaxCluster(nodes, [...springs, ...(cfg.links ?? [])], cfg.relax.steps, cfg.relax);
	const xy = (id: BodyId): Vec2 => [index.get(id)!.x, index.get(id)!.y];
	const field = makeTwistField(xy('D1'), xy('D2'), xy('K'), cfg.field);
	const bodies = Object.fromEntries(
		specs.map((s) => {
			const { x, y } = index.get(s.id)!;
			const yaw = field(x, y, (s.z0 + s.z1) / 2) + PHASE[s.role];
			return [s.id, { x, y, z0: s.z0, z1: s.z1, w: s.w, d: s.d, yaw }];
		})
	) as Record<BodyId, Placed>;
	return { bodies, field };
}

// ── helpers ───────────────────────────────────────────────────────────────────────────────

/** World plan point of a local offset (u along the body's yaw axis, v across it). */
function local(p: Placed, u: number, v: number): Vec2 {
	const [dx, dy] = rot2(u, v, p.yaw);
	return [p.x + dx, p.y + dy];
}

function part(b: Builder, p: Placed, u: number, v: number, w: number, d: number, z0: number, z1: number, l: Look) {
	const [x, y] = local(p, u, v);
	return rbox(b, x, y, z0, z1, w, d, p.yaw, l);
}

const lerp3 = (a: Vec3, c: Vec3, t: number): Vec3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
const v3 = ([x, y]: Vec2, z: number): Vec3 => [x, y, z];

function chamferPoly(p: Placed, cut: number): Vec2[] {
	const [hw, hd] = [p.w / 2, p.d / 2];
	const corners: Vec2[] = [[-hw, -hd], [hw - cut, -hd], [hw, -hd + cut], [hw, hd], [-hw, hd]];
	return corners.map(([u, v]) => local(p, u, v));
}

// ── volumes ───────────────────────────────────────────────────────────────────────────────

function buildCores(b: Builder, { K, K2 }: Record<BodyId, Placed>) {
	part(b, K, 0, 0, K.w, K.d, K.z0, K.z1, M.concrete);
	part(b, K, 0.6, -K.d / 2 - 0.03, 0.7, 0.08, 5.5, 10, M.window);
	part(b, K2, 0, 0, K2.w, K2.d, K2.z0, K2.z1, M.concrete);
}

function buildLeftCluster(b: Builder, { D1, B1, W1, C1 }: Record<BodyId, Placed>, pierSize = 0.45) {
	drum(b, D1.x, D1.y, radii.D1, D1.z0, D1.z1, M.concrete, 40);
	annulusArc(b, D1.x, D1.y, radii.D1 - 1.15, radii.D1 - 0.2, D1.z1, D1.z1 + 1.1, D1.yaw - deg(55), D1.yaw + deg(240), M.hedge, 22);
	part(b, B1, 0, 0, B1.w, B1.d, B1.z0, B1.z1, M.concrete);
	uHedge(b, B1.x, B1.y, B1.w - 1.6, B1.d - 1.4, B1.z1, B1.z1 + 0.9, B1.yaw, 0.45, 'N', M.hedge);
	for (const u of [-2.2, 2.2]) part(b, B1, u, -1.3, pierSize, pierSize, 0, B1.z0, M.concrete);
	part(b, W1, 0, 0, 6, 2.6, 0.9, 7, M.timber);
	part(b, W1, 1.2, -1.33, 1.4, 0.06, 2.2, 5.6, M.window);
	openFrame(b, W1.x, W1.y, 0, W1.z1, W1.w, W1.d, W1.yaw, 2, 3, 1, 0.09, M.teal, { xBrace: true });
	hopper(b, C1.x, C1.y, C1.z0, C1.z0 + 2, 2.2, 1.8, C1.w, C1.d, C1.yaw, M.metal);
	part(b, C1, 0, 0, C1.w, C1.d, C1.z0 + 2, C1.z1, M.white);
	solarRoof(b, C1.x, C1.y, C1.z1, C1.w, C1.d, C1.yaw, 0);
}

function buildCentre(b: Builder, bodies: Record<BodyId, Placed>) {
	const { W2 } = bodies;
	b.prism(chamferPoly(W2, 1.1), W2.z0, W2.z1, M.timber);
	part(b, W2, 0, 0, W2.w - 0.4, W2.d - 0.4, W2.z1, W2.z1 + 0.18, M.timberWarm);
	part(b, W2, -1.4, 0.8, 1.6, 1.1, W2.z1 + 0.18, W2.z1 + 0.6, M.timberWarm);
	part(b, W2, -1.4, 0.8, 1.4, 0.9, W2.z1 + 0.6, W2.z1 + 1.1, M.hedge);
	part(b, W2, 1.2, -W2.d / 2 - 0.03, 1.4, 0.08, W2.z0 + 0.5, W2.z1 - 0.4, M.window);
	for (const u of [-2.2, 1.4]) part(b, W2, u, -1, 0.4, 0.4, 0, W2.z0, M.concrete);
	buildCentreUpper(b, bodies);
}

function buildCentreUpper(b: Builder, { B3, C2, C3 }: Record<BodyId, Placed>) {
	part(b, B3, 0, 0, B3.w, B3.d, B3.z0, B3.z1, M.concrete);
	part(b, B3, 0.4, 0.9, 1.4, 1.4, 0, B3.z0, M.concrete);
	part(b, B3, -0.5, -B3.d / 2 - 0.03, 1, 0.08, B3.z0 + 1.2, B3.z1 - 1.6, M.window);
	part(b, B3, 0, 0, B3.w - 0.6, B3.d - 1, B3.z1, B3.z1 + 0.4, M.timberWarm);
	uHedge(b, B3.x, B3.y, B3.w - 1, B3.d - 1.6, B3.z1 + 0.4, B3.z1 + 1.1, B3.yaw, 0.4, 'N', M.hedge);
	part(b, C2, 0, 0, C2.w, C2.d, C2.z0, C2.z1, M.white);
	solarRoof(b, C2.x, C2.y, C2.z1, C2.w, C2.d, C2.yaw, 0);
	part(b, C3, 0, 0, C3.w + 2, C3.d + 1.5, C3.z0 - 0.25, C3.z0, M.timberWarm);
	part(b, C3, -0.4, 0, C3.w - 1.4, C3.d, C3.z0, C3.z1, M.white);
	part(b, C3, -2.2, -C3.d / 2 - 0.03, 0.9, 0.08, C3.z0, C3.z0 + 2.1, M.timberWarm);
	solarRoof(b, C3.x, C3.y, C3.z1, C3.w, C3.d, C3.yaw, 0);
	openFrame(b, C3.x, C3.y, C3.z0, C3.z1, C3.w + 2, C3.d + 1.5, C3.yaw, 1, 3, 2, 0.08, M.teal, { railH: 1.05 });
}

function buildRightCluster(
	b: Builder, { D2, D3, W3, F2, C4 }: Record<BodyId, Placed>, veranda = buildVeranda, siding = false,
	slat: Look = ROT_LOOK.timber
) {
	const drumBase = 6.5;
	const [sx, sy] = local(D2, 0, 1.2);
	drum(b, sx, sy, radii.D2 * 0.6, 0, drumBase, M.concrete);
	drum(b, D2.x, D2.y, radii.D2, drumBase, D2.z1, M.concrete, 34);
	annulusArc(b, D2.x, D2.y, radii.D2 - 0.85, radii.D2 - 0.15, D2.z1, D2.z1 + 0.9, D2.yaw + deg(110), D2.yaw + deg(430), M.hedge, 20);
	part(b, C4, 0, 0, C4.w, C4.d, C4.z0, C4.z1, M.white);
	part(b, C4, 0.9, -C4.d / 2 - 0.03, 1, 0.08, C4.z0 + 0.1, C4.z0 + 2.2, M.window);
	solarRoof(b, C4.x, C4.y, C4.z1, C4.w, C4.d, C4.yaw, 0);
	drum(b, D3.x, D3.y, radii.D3, D3.z0, D3.z1, M.concrete);
	b.column(D3.x, D3.y, radii.D3 * 0.62, D3.z1, D3.z1 + 0.45, M.timberWarm, 20);
	b.column(D3.x, D3.y, radii.D3 * 0.52, D3.z1 + 0.45, D3.z1 + 1.0, M.hedge, 20);
	b.prism(chamferPoly(W3, 0.9), W3.z0, W3.z0 + 2.4, M.timber);
	b.prism(chamferPoly({ ...W3, w: W3.w - 0.6 }, 0.9), W3.z0 + 2.5, W3.z1, M.timber);
	part(b, W3, -0.6, -W3.d / 2 - 0.03, 1.2, 0.08, W3.z0 + 0.5, W3.z0 + 2, M.window);
	if (siding) battens(b, W3, 0.9, W3.z0 + 0.15, W3.z1 - 0.15, slat);
	veranda(b, F2);
}

function buildVeranda(b: Builder, F2: Placed) {
	const levelH = (F2.z1 - F2.z0) / 3;
	openFrame(b, F2.x, F2.y, F2.z0, F2.z1, F2.w, F2.d, F2.yaw, 3, 2, 2, 0.1, M.teal, { deckLook: M.timberWarm, railH: 1.05 });
	part(b, F2, -1.5, 1.1, 2.6, 3.6, 0.6, levelH * 2 - 0.1, M.timber);
	part(b, F2, 0.8, 0.6, 2.6, 4, levelH, F2.z1 - 0.2, M.glass);
	part(b, F2, 0, -F2.d / 2 + 0.05, F2.w - 0.2, 0.06, levelH * 2, levelH * 2 + 1.0, M.glass);
	part(b, F2, 0.6, -F2.d / 2 + 0.45, 4, 0.7, levelH, levelH + 0.5, M.timberWarm);
	part(b, F2, 0.6, -F2.d / 2 + 0.45, 3.8, 0.55, levelH + 0.5, levelH + 0.95, M.hedge);
}

// ── connectors (solved after relaxation) ──────────────────────────────────────────────────

function buildSkyTubes(b: Builder, { C1, C2, C4 }: Record<BodyId, Placed>, tube: TubeConfig = TUBE) {
	skyTube(b, [C1.x, C1.y, tube.t1Z], [C2.x, C2.y, tube.t1Z], tube.r, M.charcoal);
	skyTube(b, [C2.x, C2.y, tube.t2Z], [C4.x, C4.y, tube.t2Z], tube.r, M.charcoal);
}

function orangeLanding(b: Builder, { W2 }: Record<BodyId, Placed>, field: YawField): Placed {
	const [lw, ld] = ORANGE.landing;
	const [x, y] = local(W2, W2.w / 2 - lw / 2 + 0.4, -(W2.d / 2 + ld / 2 + 0.1));
	const L: Placed = { x, y, z0: ORANGE.landingZ - ORANGE.floorT, z1: ORANGE.landingZ, w: lw, d: ld, yaw: field(x, y, ORANGE.landingZ) };
	part(b, L, 0, 0, lw, ld, L.z0, L.z1, M.orange);
	for (const v of [-ld / 2 + 0.17, ld / 2 - 0.17]) part(b, L, 0, v, lw, 0.34, L.z1, L.z1 + ORANGE.wallH, M.orange);
	part(b, L, -lw / 2 + 0.17, 0, 0.34, ld, L.z1, L.z1 + ORANGE.wallH, M.orange);
	return L;
}

function buildOrangeV(b: Builder, bodies: Record<BodyId, Placed>, field: YawField) {
	const { B3, D3 } = bodies;
	const L = orangeLanding(b, bodies, field);
	const from = v3(local(L, 0.4, 0), ORANGE.landingZ);
	const up = v3(local(B3, 0.6, 0), ORANGE.upZ);
	const down: Vec3 = [D3.x, D3.y + radii.D3 + ORANGE.dockClear, ORANGE.downZ];
	uRamp(b, from, up, ORANGE.width, ORANGE.wallH, ORANGE.floorT, M.orange);
	uRamp(b, from, down, ORANGE.width, ORANGE.wallH, ORANGE.floorT, M.orange);
	pier(b, down[0], down[1], 0, ORANGE.downZ - ORANGE.floorT, 0.5, M.concrete);
	centralStair(b, lerp3(from, down, 0.45), field);
	return L;
}

/** Stair rising from the ground toward the descending arm; yaw = field + radial phase. */
function centralStair(b: Builder, top: Vec3, field: YawField) {
	const yaw = field(top[0], top[1], top[2]) + PHASE.tangential;
	const rise = top[2] - ORANGE.floorT;
	const run = rise / COBALT.stairSlope;
	const width = 1.8;
	const back = ORANGE.width / 2 + run;
	const [bx, by] = rot2(-back, -width / 2, yaw);
	rotSteps(b, [top[0] + bx, top[1] + by, 0], yaw, run, rise, width, 12, M.concreteDark, { solid: true });
}

/** BL climbs from a foot set off B1 to beneath the orange landing; BS branches at field − 90°. */
function buildCobalt(b: Builder, { B1 }: Record<BodyId, Placed>, landing: Placed, field: YawField) {
	const foot: Vec3 = [B1.x + 0.5, B1.y - COBALT.footDrop, COBALT.footZ];
	const top: Vec3 = [landing.x, landing.y, COBALT.topZ];
	uRamp(b, foot, top, COBALT.width, COBALT.wallH, COBALT.floorT, M.cobalt);
	for (const t of [0.06, 0.55, 1]) {
		const [x, y, z] = lerp3(foot, top, t);
		pier(b, x, y, 0, z - COBALT.floorT, 0.5, M.concrete);
	}
	const joint = lerp3(foot, top, COBALT.joint);
	const yaw = field(joint[0], joint[1], joint[2]) - PHASE.tangential;
	const run = joint[2] / COBALT.stairSlope;
	const [dx, dy] = rot2(run + COBALT.width / 2, 0, yaw);
	const climb = yaw + Math.PI;
	const [lx, ly] = rot2(0, -COBALT.stairWidth / 2, climb);
	const start: Vec3 = [joint[0] + dx + lx, joint[1] + dy + ly, 0];
	rotSteps(b, start, climb, run, joint[2] - COBALT.floorT, COBALT.stairWidth, 10, M.cobalt, { thickness: 0.25, wallH: 0.45, solid: true });
}

// ── round 2: open central void, long V-spine, slender cobalt ──────────────────────────────

type OrangeR2 = Readonly<{
	width: number; wallH: number; floorT: number; landing: readonly [number, number];
	/** Landing overlap into W2's right end and its lift above W2's roof. */
	tuck: number; lift: number; armU: number; upZ: number; downZ: number; upInset: number;
	/** Dock behind D3 (offset from D3 in plan) and its concrete abutment size. */
	dock: readonly [number, number]; abutment: readonly [number, number];
}>;
type CobaltR2 = Readonly<{
	width: number; wallH: number; floorT: number; footZ: number; topZ: number;
	/** Foot offset from relaxed B1 and top offset in the landing frame (u, v). */
	foot: readonly [number, number]; top: readonly [number, number]; pier: number;
	stairWidth: number; stairSlope: number; stairGap: number; joint: number; splayGain: number; splayMax: number;
}>;
type StairR2 = Readonly<{ topZ: number; width: number; slope: number; offset: number }>;
type R2Config = Readonly<{
	id: string; title: string; layout: M4Config; orange: OrangeR2; cobalt: CobaltR2; stair: StairR2;
	tube: TubeConfig; pierSize: number; siding: boolean;
}>;

const BATTEN = { step: 0.5, w: 0.07, t: 0.07, margin: 0.25 } as const;

/** Vertical pale-timber battens on the front (−v) and right (+u) faces of a chamfered body. */
function battens(b: Builder, p: Placed, cut: number, z0: number, z1: number, slat: Look = ROT_LOOK.timber) {
	const [hw, hd] = [p.w / 2, p.d / 2];
	const lay = (from: number, to: number, at: (s: number) => [number, number, number, number]) => {
		const n = Math.max(1, Math.floor((to - from) / BATTEN.step));
		for (let i = 0; i <= n; i++) {
			const [u, v, w, d] = at(from + (to - from) * i / n);
			part(b, p, u, v, w, d, z0, z1, slat);
		}
	};
	lay(-hw + BATTEN.margin, hw - cut - BATTEN.margin, (u) => [u, -hd - BATTEN.t / 2, BATTEN.w, BATTEN.t]);
	lay(-hd + cut + BATTEN.margin, hd - BATTEN.margin, (v) => [hw + BATTEN.t / 2, v, BATTEN.t, BATTEN.w]);
}

/** W2 with a clean pale timber roof deck, two slender piers clear of the cobalt ramp. */
function buildW2R2(b: Builder, W2: Placed, pierSize: number, siding: boolean) {
	b.prism(chamferPoly(W2, 1.1), W2.z0, W2.z1, M.timber);
	part(b, W2, -0.2, 0, W2.w - 0.6, W2.d - 0.3, W2.z1, W2.z1 + 0.16, M.timberWarm);
	part(b, W2, 1.0, -W2.d / 2 - (siding ? 0.1 : 0.03), 1.4, 0.08, W2.z0 + 0.5, W2.z1 - 0.4, M.window);
	if (siding) battens(b, W2, 1.1, W2.z0 + 0.15, W2.z1 - 0.15);
	for (const u of [-2.4, -0.4]) part(b, W2, u, 0.6, pierSize, pierSize, 0, W2.z0, M.concrete);
}

/** F2 without the solid lid: teal bars, two thin decks, glass, a timber room and the low planter. */
function buildVerandaAiry(b: Builder, F2: Placed) {
	const levelH = (F2.z1 - F2.z0) / 3;
	openFrame(b, F2.x, F2.y, F2.z0, F2.z1, F2.w, F2.d, F2.yaw, 3, 2, 2, 0.08, M.teal, { railH: 1.05 });
	for (const level of [1, 2]) {
		const z = F2.z0 + level * levelH;
		part(b, F2, 0, 0, F2.w - 0.1, F2.d - 0.1, z - 0.12, z, M.timberWarm);
	}
	part(b, F2, -1.5, 1.1, 2.4, 3.2, levelH, levelH * 2 - 0.12, M.timber);
	part(b, F2, 0.9, 0.7, 2.4, 3.4, levelH * 2, F2.z1 - 0.7, M.glass);
	part(b, F2, 0, -F2.d / 2 + 0.05, F2.w - 0.2, 0.05, levelH * 2, levelH * 2 + 1.0, M.glass);
	part(b, F2, 0.6, -F2.d / 2 + 0.45, 4, 0.7, levelH, levelH + 0.5, M.timberWarm);
	part(b, F2, 0.6, -F2.d / 2 + 0.45, 3.8, 0.55, levelH + 0.5, levelH + 0.95, M.hedge);
}

/** Shared landing tucked into W2's right end; deep walls front and back, open toward the void. */
function orangeLandingR2(b: Builder, W2: Placed, o: OrangeR2, field: YawField): Placed {
	const [lw, ld] = o.landing;
	const [x, y] = local(W2, W2.w / 2 + lw / 2 - o.tuck, 0);
	const z = W2.z1 + o.lift;
	const L: Placed = { x, y, z0: z - o.floorT, z1: z, w: lw, d: ld, yaw: field(x, y, z) };
	part(b, L, 0, 0, lw, ld, L.z0, L.z1, M.orange);
	for (const v of [-ld / 2 + o.floorT / 2, ld / 2 - o.floorT / 2]) part(b, L, 0, v, lw, o.floorT, L.z1, L.z1 + o.wallH, M.orange);
	return L;
}

/** Concrete abutment behind D3 that swallows the descending arm; yaw sampled from the field. */
function dockAbutment(b: Builder, { D3 }: Record<BodyId, Placed>, o: OrangeR2, field: YawField): Vec3 {
	const [x, y] = [D3.x + o.dock[0], D3.y + radii.D3 + o.dock[1]];
	const [w, d] = o.abutment;
	const top = o.downZ + o.wallH + 0.3;
	rbox(b, x + w / 4, y, 0, top, w, d, field(x, y, top / 2), M.concrete);
	return [x - w / 4, y, o.downZ];
}

/** Folded V: one landing at W2, an arm climbing back-right into B3, an arm descending into the dock. */
function buildOrangeVR2(b: Builder, bodies: Record<BodyId, Placed>, o: OrangeR2, field: YawField) {
	const { W2, B3 } = bodies;
	const L = orangeLandingR2(b, W2, o, field);
	const from = v3(local(L, o.armU, 0), L.z1);
	const up = v3(local(B3, -B3.w / 2 + o.upInset, 0), o.upZ);
	const down = dockAbutment(b, bodies, o, field);
	uRamp(b, from, up, o.width, o.wallH, o.floorT, M.orange);
	uRamp(b, from, down, o.width, o.wallH, o.floorT, M.orange);
	return { L, from, up, down };
}

/** Grey stair recessed under the spine, climbing into K's front face; yaw = field + tangential. */
function centralStairR2(b: Builder, K: Placed, st: StairR2, field: YawField) {
	const [tx, ty] = local(K, st.offset, -K.d / 2 - 0.05);
	const yaw = field(tx, ty, st.topZ) + PHASE.tangential;
	const run = st.topZ / st.slope;
	const [bx, by] = rot2(-run, -st.width / 2, yaw);
	rotSteps(b, [tx + bx, ty + by, 0], yaw, run, st.topZ, st.width, 12, M.concreteDark, { solid: true });
	return yaw;
}

/** BL from a single front pier up to beneath the landing; BS runs steeply alongside, splayed by the field. */
function buildCobaltR2(b: Builder, { B1 }: Record<BodyId, Placed>, L: Placed, c: CobaltR2, field: YawField) {
	const foot: Vec3 = [B1.x + c.foot[0], B1.y + c.foot[1], c.footZ];
	const top = v3(local(L, c.top[0], c.top[1]), c.topZ);
	uRamp(b, foot, top, c.width, c.wallH, c.floorT, M.cobalt);
	const climb = Math.atan2(top[1] - foot[1], top[0] - foot[0]);
	const [px, py] = rot2(0.45, 0, climb);
	pier(b, foot[0] + px, foot[1] + py, 0, c.footZ - c.floorT, c.pier, M.concrete);
	const joint = lerp3(foot, top, c.joint);
	const splay = Math.max(-c.splayMax, Math.min(c.splayMax, c.splayGain * (field(...joint) - field(...top))));
	const yaw = climb + splay;
	const rise = joint[2] - c.floorT;
	const run = rise / c.stairSlope;
	const [ox, oy] = rot2(0, -(c.width / 2 + c.stairGap + c.stairWidth / 2), climb);
	const [rx, ry] = rot2(-run, -c.stairWidth / 2, yaw);
	const start: Vec3 = [joint[0] + ox + rx, joint[1] + oy + ry, 0];
	rotSteps(b, start, yaw, run, rise, c.stairWidth, 9, M.cobalt, { thickness: 0.28, wallH: 0.4 });
	return { foot, top, climb, splay };
}

function m4r2(cfg: R2Config): LabScene {
	const b = new Builder();
	const { bodies, field } = layoutM4(cfg.layout);
	buildCores(b, bodies);
	buildLeftCluster(b, bodies, cfg.pierSize);
	buildW2R2(b, bodies.W2, cfg.pierSize, cfg.siding);
	buildCentreUpper(b, bodies);
	buildRightCluster(b, bodies, buildVerandaAiry, cfg.siding);
	buildSkyTubes(b, bodies, cfg.tube);
	const { L } = buildOrangeVR2(b, bodies, cfg.orange, field);
	centralStairR2(b, bodies.K, cfg.stair, field);
	buildCobaltR2(b, bodies, L, cfg.cobalt, field);
	return makeScene(cfg.id, cfg.title, b);
}

const COBALT_R2: CobaltR2 = {
	width: 1.7, wallH: 0.6, floorT: 0.3, footZ: 1.7, topZ: 2.2, foot: [-0.2, -9.3], top: [-0.4, -0.6], pier: 0.36,
	stairWidth: 1.1, stairSlope: 1.05, stairGap: 0.12, joint: 0.5, splayGain: 0.5, splayMax: deg(8)
};

export const M4_R2A: R2Config = {
	id: 'm4-r2a',
	title: 'ROT · M4 r2a · damped twist field, wide central springs, long V-spine',
	layout: {
		field: { ...FIELD, left: { strength: deg(30), sigma: 5.2 }, right: { strength: deg(-30), sigma: 5 }, edge: { r0: 7.5, width: 4.5, amount: 0.75 } },
		relax: { ...RELAX, steps: 60 },
		bodies: {
			D1: { rest: 10 }, D2: { rest: 9.8 }, D3: { halfGap: 0.3, bearing: 280, rest: 9.4 },
			B1: { bearing: -100, rest: 6.8, halfGap: 0 },
			W2: { bearing: 226, rest: 8.4, z0: 2.9, z1: 5.9, halfGap: -0.2 },
			B3: { bearing: -28, rest: 6.4, halfGap: 0.15 }
		},
		links: [{ a: 'D1', b: 'W2', rest: 10.6, k: 2 }, { a: 'D2', b: 'B3', rest: 7.0, k: 1.5 }]
	},
	orange: {
		width: 2.7, wallH: 1.5, floorT: 0.38, landing: [2.9, 3.2], tuck: 0.4, lift: -0.2, armU: -0.3, upZ: 8.9, downZ: 1.9, upInset: 0.7,
		dock: [-2.0, 0.3], abutment: [2.6, 3]
	},
	cobalt: COBALT_R2,
	stair: { topZ: 3.0, width: 1.8, slope: 0.75, offset: 0.4 },
	tube: TUBE, pierSize: 0.4, siding: false
};

export const M4_R2B: R2Config = {
	id: 'm4-r2b',
	title: 'ROT · M4 r2b · steep vertical twist, wide repulsion, deep V-ribbon',
	layout: {
		field: {
			...FIELD, left: { strength: deg(32), sigma: 5.6 }, right: { strength: deg(-32), sigma: 5.2 },
			twist: { zRef: 6, rate: deg(-1.4) }, edge: { r0: 8, width: 4, amount: 0.8 }
		},
		relax: { ...RELAX, steps: 60, repulsionK: 2.4 },
		bodies: {
			K: { w: 3.3, d: 3.3, z1: 12 },
			D1: { rest: 10.4 }, D2: { rest: 10.2 }, D3: { halfGap: 0.3, bearing: 280, rest: 9.4 },
			B1: { bearing: -100, rest: 6.8, halfGap: 0, z0: 3.3, z1: 6.6 },
			W2: { bearing: 226, rest: 8.6, z0: 3.4, z1: 6.4, halfGap: -0.2 },
			B3: { bearing: -28, rest: 6.6, halfGap: 0.15, z1: 11 },
			C1: { rest: 1.8 }, C2: { z0: 12, z1: 15, halfGap: 1.2 }, C4: { halfGap: 1.2 }
		},
		links: [{ a: 'D1', b: 'W2', rest: 10.9, k: 2 }, { a: 'D2', b: 'B3', rest: 7.2, k: 1.5 }]
	},
	orange: {
		width: 2.9, wallH: 1.6, floorT: 0.45, landing: [3.0, 3.4], tuck: 0.4, lift: -0.3, armU: -0.3, upZ: 9.0, downZ: 2.0, upInset: 0.7,
		dock: [-2.0, 0.3], abutment: [2.8, 3.2]
	},
	cobalt: { ...COBALT_R2, footZ: 1.9, topZ: 2.6, wallH: 0.65 },
	stair: { topZ: 3.2, width: 1.8, slope: 0.75, offset: 0.3 },
	tube: { r: 0.4, t1Z: 12.1, t2Z: 13.2 }, pierSize: 0.32, siding: true
};

// ── round 3: projecting cobalt pier-ramp, attached stair, corner glass slot ───────────────

type CobaltR3 = Readonly<{
	width: number; wallH: number; floorT: number;
	/** Outer tip offset from relaxed B1 and its height; top offset in the landing frame (u, v). */
	tip: readonly [number, number]; tipZ: number; top: readonly [number, number]; topZ: number;
	/** One slender front pier, set back from the tip along the climb. */
	pier: number; pierInset: number;
	/** Stair: top fraction along BL from the tip, flight shape and the field-driven outward splay. */
	joint: number; stairWidth: number; stairSlope: number; steps: number; stairWallH: number; stringerT: number;
	splayBase: number; splayGain: number; splayMax: number;
}>;
type SlotR3 = Readonly<{ width: number; inset: number; jamb: number; jambDepth: number; sill: number }>;
type R3Config = Readonly<{
	id: string; title: string; layout: M4Config; orange: OrangeR2; cobalt: CobaltR3; stair: StairR2; slot: SlotR3;
	tube: TubeConfig; pierSize: number;
}>;

/** Recessed glass slot on W2's chamfered front-right corner (face −v points outward), framed by proud warm-timber jambs. */
function cornerSlot(b: Builder, W2: Placed, cut: number, s: SlotR3) {
	const [hw, hd] = [W2.w / 2, W2.d / 2];
	const [x, y] = local(W2, hw - cut / 2, -hd + cut / 2);
	const face: Placed = { ...W2, x, y, yaw: W2.yaw + deg(45) };
	const [z0, z1] = [W2.z0 + s.sill, W2.z1 - s.sill];
	part(b, face, 0, -s.inset, s.width, 0.04, z0, z1, M.window);
	part(b, face, 0, -s.inset - 0.03, s.width, 0.02, z0, z1, ROT_LOOK.glass);
	for (const u of [-1, 1]) part(b, face, u * (s.width / 2 + s.jamb / 2), -s.jambDepth / 2, s.jamb, s.jambDepth, z0 - s.jamb, z1 + s.jamb, M.timberWarm);
	const rails: readonly (readonly [number, number])[] = [[z0 - s.jamb, z0], [z1, z1 + s.jamb]];
	for (const [a, c] of rails) part(b, face, 0, -s.jambDepth / 2, s.width + 2 * s.jamb, s.jambDepth, a, c, M.timberWarm);
}

/** W2 with warm vertical slats and the corner glass slot instead of the front door cut-out. */
function buildW2R3(b: Builder, W2: Placed, pierSize: number, slot: SlotR3) {
	const cut = 1.1;
	b.prism(chamferPoly(W2, cut), W2.z0, W2.z1, M.timber);
	part(b, W2, -0.2, 0, W2.w - 0.6, W2.d - 0.3, W2.z1, W2.z1 + 0.16, M.timberWarm);
	battens(b, W2, cut, W2.z0 + 0.15, W2.z1 - 0.15, M.timberWarm);
	cornerSlot(b, W2, cut, slot);
	for (const u of [-2.4, -0.4]) part(b, W2, u, 0.6, pierSize, pierSize, 0, W2.z0, M.concrete);
}

/**
 * BL projects from beneath the landing far out to a free tip on one slender pier. BS hangs off
 * BL's right sidewall at `joint`: its top tread is flush with BL's floor and its inner edge
 * touches the wall's outer face; it descends toward the tip, splayed outward by the field.
 */
function buildCobaltR3(b: Builder, { B1 }: Record<BodyId, Placed>, L: Placed, c: CobaltR3, field: YawField) {
	const tip: Vec3 = [B1.x + c.tip[0], B1.y + c.tip[1], c.tipZ];
	const top = v3(local(L, c.top[0], c.top[1]), c.topZ);
	uRamp(b, tip, top, c.width, c.wallH, c.floorT, M.cobalt);
	const climb = Math.atan2(top[1] - tip[1], top[0] - tip[0]);
	const [px, py] = rot2(c.pierInset, 0, climb);
	pier(b, tip[0] + px, tip[1] + py, 0, c.tipZ - c.floorT, c.pier, M.concrete);
	const joint = lerp3(tip, top, c.joint);
	const swirl = c.splayGain * (field(...joint) - field(...top));
	const splay = Math.max(-c.splayMax, Math.min(c.splayMax, c.splayBase + swirl));
	const yaw = climb + splay;
	const run = joint[2] / c.stairSlope;
	const [hx, hy] = rot2(0, -c.width / 2, climb);
	const [sx, sy] = rot2(-run, -c.stairWidth, yaw);
	const start: Vec3 = [joint[0] + hx + sx, joint[1] + hy + sy, 0];
	const [mx, my] = rot2(0, c.stairWidth / 2, yaw);
	const [fx, fy] = rot2(run, 0, yaw);
	const foot: Vec3 = [start[0] + mx, start[1] + my, 0];
	uRamp(b, foot, [foot[0] + fx, foot[1] + fy, joint[2] - joint[2] / c.steps], c.stairWidth, c.stairWallH, c.stringerT, M.cobalt);
	rotSteps(b, start, yaw, run, joint[2], c.stairWidth, c.steps, M.cobalt, { thickness: c.stringerT });
	return { tip, top, joint, climb, splay };
}

function m4r3(cfg: R3Config): LabScene {
	const b = new Builder();
	const { bodies, field } = layoutM4(cfg.layout);
	buildCores(b, bodies);
	buildLeftCluster(b, bodies, cfg.pierSize);
	buildW2R3(b, bodies.W2, cfg.pierSize, cfg.slot);
	buildCentreUpper(b, bodies);
	buildRightCluster(b, bodies, buildVerandaAiry, true, M.timberWarm);
	buildSkyTubes(b, bodies, cfg.tube);
	const { L } = buildOrangeVR2(b, bodies, cfg.orange, field);
	centralStairR2(b, bodies.K, cfg.stair, field);
	buildCobaltR3(b, bodies, L, cfg.cobalt, field);
	return makeScene(cfg.id, cfg.title, b);
}

export const M4_R3: R3Config = {
	id: 'm4-r3',
	title: 'ROT · M4 r3 · projecting cobalt pier-ramp, attached stair, open sky-tube',
	layout: {
		...M4_R2B.layout,
		bodies: {
			...M4_R2B.layout.bodies,
			D1: { rest: 11.2 },
			W2: { ...M4_R2B.layout.bodies?.W2, z0: 3.9, z1: 6.9 }
		}
	},
	/** W2 rises 0.5 m to clear BL's walls; the lift drops 0.5 m so the landing keeps r2b's height. */
	orange: { ...M4_R2B.orange, lift: M4_R2B.orange.lift - 0.5 },
	cobalt: {
		width: 2.0, wallH: 0.85, floorT: 0.3, tip: [-0.58, -11.2], tipZ: 1.7, top: [-0.4, -0.6], topZ: 2.9,
		pier: 0.34, pierInset: 0.55,
		joint: 0.45, stairWidth: 1.1, stairSlope: 0.85, steps: 12, stairWallH: 0.4, stringerT: 0.22,
		splayBase: deg(8), splayGain: 0.5, splayMax: deg(14)
	},
	stair: { topZ: 3.2, width: 1.5, slope: 0.95, offset: 0.2 },
	slot: { width: 0.95, inset: 0.0, jamb: 0.12, jambDepth: 0.16, sill: 0.45 },
	tube: M4_R2B.tube, pierSize: M4_R2B.pierSize
};

// ── variant ───────────────────────────────────────────────────────────────────────────────

function m4r1(): LabScene {
	const b = new Builder();
	const { bodies, field } = layoutM4();
	buildCores(b, bodies);
	buildLeftCluster(b, bodies);
	buildCentre(b, bodies);
	buildRightCluster(b, bodies);
	buildSkyTubes(b, bodies);
	const landing = buildOrangeV(b, bodies, field);
	buildCobalt(b, bodies, landing, field);
	return makeScene('m4-r1', 'ROT · M4 r1 · dual-vortex twist field + force relaxation', b);
}

export const m4Variants: Record<string, () => LabScene> = {
	'm4-r1': m4r1,
	'm4-r2a': () => m4r2(M4_R2A),
	'm4-r2b': () => m4r2(M4_R2B),
	'm4-r3': () => m4r3(M4_R3)
};
