import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicPlateBetween, acrylicSlab, acrylicWallRing } from './acrylic';
import { nest, type BaseShellParams, type NestCore, type ShellRule } from './types';

/** Arm M1 parameters: an own polygon shell. Every length is a share of the core bounds or of
 * the shell gap, so the same values wrap th-12 (10 m cube) and th-26 (20 × 10 × 15 m). */
export type M1Params = BaseShellParams &
	Readonly<{
		/** Share of the shell length the stepped back-left corner notch removes. */
		notchWidthRatio: number;
		/** Share of the shell half depth the notch steps in (capped by `minClearanceRatio`). */
		notchDepthRatio: number;
		/** Share of the shorter shell half side a chamfered corner cuts (capped). */
		chamferRatio: number;
		/** Outward push of a side prow as a share of the shorter shell half side. */
		cantileverRatio: number;
		/** Position of a side prow along its side, 0 at its start corner. */
		prowAtRatio: number;
		/** Share of the gap that stays clear between core bounds and any inner shell face. */
		minClearanceRatio: number;
		/** Height of the hovering wall skirt above ground as a share of the core height. */
		skirtRatio: number;
		/** Slope of ramp legs against the ground. */
		legSlopeRad: number;
		/** Plan direction of the first leg sector in the shell frame; sectors follow evenly. */
		legPhaseRad: number;
		/** Share of its carrying edge a leg spans. */
		legWidthRatio: number;
		/** Sideways spread of a ramp foot per metre of reach. */
		legFlareRatio: number;
		/** Height of a folded leg's crease as a share of the skirt height. */
		foldHeightRatio: number;
		/** Inward kick of a folded leg's crease as a share of the gap (capped). */
		foldKickRatio: number;
		/** Cornice lip reach as a share of the gap. */
		lipRatio: number;
		/** Ground apron margin beyond walls and leg feet as a share of the gap. */
		apronMarginRatio: number;
	}>;

export const m1Params: M1Params = {
	shellOffsetM: 1,
	facetCount: 9,
	shellYawRad: 0.06,
	legCount: 3,
	topSlopeRad: 0.05,
	wallThicknessM: 0.12,
	topClearanceM: 0.5,
	notchWidthRatio: 0.32,
	notchDepthRatio: 0.15,
	chamferRatio: 0.3,
	cantileverRatio: 0.14,
	prowAtRatio: 0.55,
	minClearanceRatio: 0.35,
	skirtRatio: 0.3,
	legSlopeRad: 0.75,
	legPhaseRad: (-3 * Math.PI) / 4,
	legWidthRatio: 0.45,
	legFlareRatio: 0.18,
	foldHeightRatio: 0.5,
	foldKickRatio: 0.5,
	lipRatio: 0.35,
	apronMarginRatio: 0.4
};

const id = 'nest-m1';
const minFacets = 4;
const maxFacets = 10;

/** The shell's own plan frame: centre on the core, axes turned by the shell yaw. */
export type Frame = Readonly<{ center: Vec2; u: Vec2; v: Vec2 }>;

export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
export const lerp = (a: Vec2, b: Vec2, k: number) => add(a, mul(sub(b, a), k));
export const unit = (a: Vec2) => mul(a, 1 / Math.hypot(a[0], a[1]));
/** Outward normal of a counterclockwise ring edge (right of travel). */
export const rightNormal = (a: Vec2, b: Vec2) => {
	const [x, y] = unit(sub(b, a));
	return [y, -x] as Vec2;
};
export const at = (p: Vec2, z: number): Vec3 => [p[0], p[1], z];

export function readFrame(core: NestCore, yaw: number): Frame {
	const { min, max } = core.bounds;
	return {
		center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2],
		u: [Math.cos(yaw), Math.sin(yaw)],
		v: [-Math.sin(yaw), Math.cos(yaw)]
	};
}

/** A shell-frame direction turned into the world. */
export const turnToWorld = ({ u, v }: Frame, [a, b]: Vec2): Vec2 => add(mul(u, a), mul(v, b));
export const toWorld = (frame: Frame, point: Vec2): Vec2 =>
	add(frame.center, turnToWorld(frame, point));
export const flat = ([x, y]: Vec2): Vec3 => [x, y, 0];

/** Half extents of the core bounds measured along the shell axes. */
export function readLocalHalf(core: NestCore, { center, u, v }: Frame): Vec2 {
	const { min, max } = core.bounds;
	const corners: Vec2[] = [
		[min[0], min[1]],
		[max[0], min[1]],
		[max[0], max[1]],
		[min[0], max[1]]
	];
	const reach = (axis: Vec2) =>
		Math.max(...corners.map((c) => Math.abs(dot(sub(c, center), axis))));
	return [reach(u), reach(v)];
}

type Corner = 'notch' | 'chamfer';

/** The order in which extra facets join the base rectangle: corner notch (2), chamfers (1)
 * and side prows (1). Corners count counterclockwise from front-left, sides follow corners. */
const facetPlan: readonly ({ corner: number; kind: Corner } | { side: number })[] = [
	{ corner: 3, kind: 'notch' },
	{ corner: 1, kind: 'chamfer' },
	{ side: 1 },
	{ corner: 0, kind: 'chamfer' },
	{ side: 2 }
];
const facetCost = (step: (typeof facetPlan)[number]) =>
	'kind' in step && step.kind === 'notch' ? 2 : 1;

/** The shell's outer plan ring in its own frame: a counterclockwise 4–10-corner polygon around
 * the core's local rectangle, with notch, chamfers and prows taken in plan order. */
export function shellRing(half: Vec2, p: M1Params): Vec2[] {
	const t = p.wallThicknessM;
	const gap = p.shellOffsetM;
	const [A, B] = [half[0] + gap + t, half[1] + gap + t];
	const short = Math.min(A, B);
	const clear = gap * p.minClearanceRatio;
	let budget = Math.min(maxFacets, Math.max(minFacets, Math.round(p.facetCount))) - minFacets;
	const corners = new Map<number, Corner>();
	const prows = new Set<number>();
	for (const step of facetPlan) {
		const cost = facetCost(step);
		if (cost > budget) continue;
		budget -= cost;
		if ('side' in step) prows.add(step.side);
		else corners.set(step.corner, step.kind);
	}
	const base: Vec2[] = [
		[-A, -B],
		[A, -B],
		[A, B],
		[-A, B]
	];
	const notchWidth = 2 * A * p.notchWidthRatio;
	const notchDepth = Math.min(2 * B * p.notchDepthRatio, gap - clear);
	const chamferCap = 2 * (gap + t) - Math.SQRT2 * (t + clear);
	const chamfer = Math.max(0, Math.min(short * p.chamferRatio, chamferCap));
	const ring: Vec2[] = [];
	base.forEach((corner, k) => {
		const prev = base[(k + 3) % 4];
		const next = base[(k + 1) % 4];
		const toPrev = unit(sub(prev, corner));
		const toNext = unit(sub(next, corner));
		const kind = corners.get(k);
		if (kind === 'chamfer')
			ring.push(add(corner, mul(toPrev, chamfer)), add(corner, mul(toNext, chamfer)));
		else if (kind === 'notch') {
			const inward = add(mul(toPrev, notchDepth), mul(toNext, notchWidth));
			ring.push(
				add(corner, mul(toPrev, notchDepth)),
				add(corner, inward),
				add(corner, mul(toNext, notchWidth))
			);
		} else ring.push(corner);
		if (prows.has(k)) {
			const along = lerp(corner, next, p.prowAtRatio);
			ring.push(add(along, mul(rightNormal(corner, next), short * p.cantileverRatio)));
		}
	});
	return ring;
}

/** One leg on a ring edge: its waist ends, outward normal and kind. */
export type Leg = Readonly<{
	edge: number;
	a: Vec2;
	b: Vec2;
	n: Vec2;
	e: Vec2;
	kind: 'ramp' | 'fold';
}>;

/** Legs by plan sectors: in each of `legCount` even sectors from `legPhaseRad`, the edge that
 * faces the sector best, weighted by length. Sectors alternate ramp and fold. */
export function chooseLegs(ring: readonly Vec2[], p: M1Params): Leg[] {
	const count = Math.max(0, Math.round(p.legCount));
	const used = new Set<number>();
	const legs: Leg[] = [];
	for (let k = 0; k < count; k++) {
		const angle = p.legPhaseRad + (2 * Math.PI * k) / count;
		const dir: Vec2 = [Math.cos(angle), Math.sin(angle)];
		let best = -1;
		let score = 0;
		ring.forEach((from, i) => {
			if (used.has(i)) return;
			const to = ring[(i + 1) % ring.length];
			const facing = dot(rightNormal(from, to), dir);
			const value = facing * Math.hypot(...sub(to, from));
			if (facing > 0 && value > score) [best, score] = [i, value];
		});
		if (best < 0) continue;
		used.add(best);
		const from = ring[best];
		const to = ring[(best + 1) % ring.length];
		const inset = (1 - p.legWidthRatio) / 2;
		legs.push({
			edge: best,
			a: lerp(from, to, inset),
			b: lerp(from, to, 1 - inset),
			n: rightNormal(from, to),
			e: unit(sub(to, from)),
			kind: k % 2 === 0 ? 'ramp' : 'fold'
		});
	}
	return legs;
}

/** Plan ends of a leg's feet on the ground, before the apron margin. */
export function legFeet(leg: Leg, skirtM: number, p: M1Params): [Vec2, Vec2] {
	const run = skirtM / Math.tan(p.legSlopeRad);
	if (leg.kind === 'ramp') {
		const spread = run * p.legFlareRatio;
		return [
			add(leg.a, add(mul(leg.n, run), mul(leg.e, -spread))),
			add(leg.b, add(mul(leg.n, run), mul(leg.e, spread)))
		];
	}
	const lower = run * p.foldHeightRatio - foldKick(p);
	const reach = Math.max(lower, p.shellOffsetM * p.apronMarginRatio);
	return [add(leg.a, mul(leg.n, reach)), add(leg.b, mul(leg.n, reach))];
}

export const foldKick = (p: M1Params) =>
	Math.min(p.shellOffsetM * p.foldKickRatio, p.shellOffsetM * (1 - p.minClearanceRatio));

/** Plates of one leg in world space: a flared ramp with two cheeks, or a creased strut that
 * kicks in towards the core and splays out to the ground. */
export function legPlates(
	leg: Leg,
	index: number,
	frame: Frame,
	z: Readonly<{ ground: number; skirt: number }>,
	p: M1Params,
	prefix = id
): Drawable[] {
	const w = (q: Vec2) => toWorld(frame, q);
	const outward = flat(turnToWorld(frame, leg.n));
	const along = turnToWorld(frame, leg.e);
	const options = { thicknessM: p.wallThicknessM };
	const [fa, fb] = legFeet(leg, z.skirt - z.ground, p);
	const name = `${prefix}-leg-${index}`;
	const top: [Vec3, Vec3] = [at(w(leg.a), z.skirt), at(w(leg.b), z.skirt)];
	const feet: [Vec3, Vec3] = [at(w(fa), z.ground), at(w(fb), z.ground)];
	if (leg.kind === 'ramp') {
		const up: Vec3 = [outward[0], outward[1], 1];
		return [
			acrylicPlateBetween(`${name}-ramp`, top, feet, { ...options, outward: up }),
			acrylicPlate(`${name}-cheek-a`, [top[0], feet[0], at(w(leg.a), z.ground)], {
				...options,
				outward: flat(mul(along, -1))
			}),
			acrylicPlate(`${name}-cheek-b`, [top[1], at(w(leg.b), z.ground), feet[1]], {
				...options,
				outward: flat(along)
			})
		];
	}
	const creaseZ = z.ground + (z.skirt - z.ground) * p.foldHeightRatio;
	const kick = mul(leg.n, -foldKick(p));
	const crease: [Vec3, Vec3] = [at(w(add(leg.a, kick)), creaseZ), at(w(add(leg.b, kick)), creaseZ)];
	return [
		acrylicPlateBetween(`${name}-fold-upper`, top, crease, { ...options, outward }),
		acrylicPlateBetween(`${name}-fold-lower`, crease, feet, { ...options, outward })
	];
}

/** Miter offset of a counterclockwise ring vertex by `d` along its edge normals. */
export function miter(ring: readonly Vec2[], i: number, d: number): Vec2 {
	const prev = ring[(i + ring.length - 1) % ring.length];
	const next = ring[(i + 1) % ring.length];
	const n1 = rightNormal(prev, ring[i]);
	const n2 = rightNormal(ring[i], next);
	return add(ring[i], mul(add(n1, n2), d / (1 + dot(n1, n2))));
}

/** The ground apron ring: the shell ring grown by the margin, with each leg's feet inserted
 * into its carrying edge as a prong. */
export function apronRing(
	ring: readonly Vec2[],
	legs: readonly Leg[],
	skirtM: number,
	p: M1Params
) {
	const margin = p.shellOffsetM * p.apronMarginRatio;
	const out: Vec2[] = [];
	ring.forEach((_, i) => {
		out.push(miter(ring, i, margin));
		const leg = legs.find(({ edge }) => edge === i);
		if (!leg) return;
		const [fa, fb] = legFeet(leg, skirtM, p);
		const push = mul(leg.n, margin);
		out.push(add(leg.a, push), add(fa, push), add(fb, push), add(leg.b, push));
	});
	return out;
}

/** Cornice lip: a sloped flange per wall top, reaching out along the wall normal, with a flat
 * triangle closing each convex corner. */
function cornice(ring: readonly Vec2[], tops: readonly number[], frame: Frame, p: M1Params) {
	const lip = p.shellOffsetM * p.lipRatio;
	const options = { thicknessM: p.wallThicknessM, outward: [0, 0, 1] as Vec3 };
	const w = (q: Vec2) => toWorld(frame, q);
	const plates: Drawable[] = [];
	ring.forEach((from, i) => {
		const j = (i + 1) % ring.length;
		const n = mul(rightNormal(from, ring[j]), lip);
		plates.push(
			acrylicPlate(
				`${id}-lip-${i}`,
				[
					at(w(from), tops[i]),
					at(w(ring[j]), tops[j]),
					at(w(add(ring[j], n)), tops[j]),
					at(w(add(from, n)), tops[i])
				],
				options
			)
		);
		const after = ring[(j + 1) % ring.length];
		const turn = sub(ring[j], from);
		const nextTurn = sub(after, ring[j]);
		if (turn[0] * nextTurn[1] - turn[1] * nextTurn[0] <= 0) return;
		const m = mul(rightNormal(ring[j], after), lip);
		plates.push(
			acrylicPlate(
				`${id}-lip-corner-${j}`,
				[at(w(ring[j]), tops[j]), at(w(add(ring[j], n)), tops[j]), at(w(add(ring[j], m)), tops[j])],
				options
			)
		);
	});
	return plates;
}

/** Arm M1 rule: an own polygon shell in its own turned frame. A procedural 4–10-corner ring
 * around the core bounds, extruded as thick open-top acrylic walls from a hovering skirt to a
 * sloped rim with a cornice lip; ramp and creased legs fold down from the skirt onto a
 * polygonal ground apron. Everything derives from the core bounds, ground and parameters. */
export const ownPolygonShellRule: ShellRule<M1Params> = (core, p) => {
	const frame = readFrame(core, p.shellYawRad);
	const half = readLocalHalf(core, frame);
	const ring = shellRing(half, p);
	const legs = chooseLegs(ring, p);
	const ground = core.groundZ;
	const height = core.bounds.max[2] - ground;
	const skirt = ground + height * p.skirtRatio;
	const rimBase = core.bounds.max[2] + p.topClearanceM + p.wallThicknessM;
	const uMin = Math.min(...ring.map(([u]) => u));
	const tops = ring.map(([u]) => rimBase + Math.tan(p.topSlopeRad) * (u - uMin));
	const world = ring.map((q) => toWorld(frame, q));
	const t = p.wallThicknessM;
	return [
		acrylicSlab(
			`${id}-apron`,
			apronRing(ring, legs, skirt - ground, p).map((q) => toWorld(frame, q)),
			ground - t,
			ground
		),
		...acrylicWallRing(id, world, skirt, tops, { thicknessM: t }),
		...cornice(ring, tops, frame, p),
		...legs.flatMap((leg, i) => legPlates(leg, i, frame, { ground, skirt }, p))
	];
};

/** Arm M1 shell rule as the registry nests it. */
export const m1Shell = ownPolygonShellRule;

/** The core nested in its own polygon shell: `nest(core, ownPolygonShellRule, m1Params)`. */
export const nestM1 = (core: NestCore) => nest(core, ownPolygonShellRule, m1Params);
