import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicSlab, acrylicWallAlong } from './acrylic';
import {
	add,
	apronRing,
	at,
	chooseLegs,
	dot,
	flat,
	legPlates,
	lerp,
	m1Params,
	mul,
	readFrame,
	readLocalHalf,
	rightNormal,
	shellRing,
	sub,
	toWorld,
	turnToWorld,
	type Frame,
	type Leg,
	type M1Params
} from './m1';
import { nest, type NestCore, type ShellRule } from './types';

/** Arm M1-a parameters: M1 plus an asymmetric stepped rim and placed legs. */
export type M1aParams = M1Params &
	Readonly<{
		/** Plan direction, in the shell frame, towards the high rim tier. */
		stepAngleRad: number;
		/** Position of the step line along that direction, as a share of the ring's reach. */
		stepOffsetRatio: number;
		/** Height of the rim step as a share of the core height. */
		stepHeightRatio: number;
		/** Canopy brim reach of the high tier's cornice as a share of the gap. */
		lipHighRatio: number;
		/** Centre of each leg along its carrying edge, 0 at the edge start. */
		legAtRatio: number;
	}>;

export const m1aParams: M1aParams = {
	...m1Params,
	facetCount: 10,
	topSlopeRad: 0.03,
	skirtRatio: 0.26,
	legSlopeRad: 0.9,
	legWidthRatio: 0.4,
	legFlareRatio: 0.15,
	stepAngleRad: 0.35,
	stepOffsetRatio: 0.1,
	stepHeightRatio: 0.25,
	lipHighRatio: 0.8,
	legAtRatio: 0.3
};

/** One rim wall run: its plan ends, its top heights and whether it belongs to the high tier. */
export type RimEdge = Readonly<{
	from: Vec2;
	to: Vec2;
	top: readonly [number, number];
	high: boolean;
}>;

/** The step face between both tiers along the step line, from low to high rim. */
export type StepBand = Readonly<{
	a: Vec2;
	b: Vec2;
	low: readonly [number, number];
	high: readonly [number, number];
}>;

type StepRule = Pick<M1aParams, 'stepAngleRad' | 'stepOffsetRatio'>;

/** Splits a counterclockwise ring at a plan step line into rim edges of a low and a high tier,
 * and pairs the line's crossings into the step faces that close the tiers inside the shell. */
export function steppedRim(
	ring: readonly Vec2[],
	lowTop: (q: Vec2) => number,
	stepM: number,
	p: StepRule
): Readonly<{ edges: RimEdge[]; bands: StepBand[]; dir: Vec2 }> {
	const dir: Vec2 = [Math.cos(p.stepAngleRad), Math.sin(p.stepAngleRad)];
	const reach = Math.max(...ring.map((q) => Math.abs(dot(q, dir))));
	const cut = reach * p.stepOffsetRatio;
	const side = (q: Vec2) => dot(q, dir) - cut;
	const top = (q: Vec2, high: boolean) => lowTop(q) + (high ? stepM : 0);
	const edge = (from: Vec2, to: Vec2): RimEdge => {
		const high = side(lerp(from, to, 0.5)) > 0;
		return { from, to, high, top: [top(from, high), top(to, high)] };
	};
	const edges: RimEdge[] = [];
	const crossings: Vec2[] = [];
	ring.forEach((from, i) => {
		const to = ring[(i + 1) % ring.length];
		const [sa, sb] = [side(from), side(to)];
		if (sa * sb >= 0) return void edges.push(edge(from, to));
		const cross = lerp(from, to, sa / (sa - sb));
		crossings.push(cross);
		edges.push(edge(from, cross), edge(cross, to));
	});
	const across: Vec2 = [-dir[1], dir[0]];
	crossings.sort((a, b) => dot(a, across) - dot(b, across));
	const bands: StepBand[] = [];
	for (let k = 0; k + 1 < crossings.length; k += 2) {
		const [a, b] = [crossings[k], crossings[k + 1]];
		bands.push({ a, b, low: [top(a, false), top(b, false)], high: [top(a, true), top(b, true)] });
	}
	return { edges, bands, dir };
}

type RimLook = Pick<M1aParams, 'shellOffsetM' | 'wallThicknessM' | 'lipRatio' | 'lipHighRatio'>;

/** Walls under each rim edge, the step faces and a cornice lip per edge (a wider canopy brim
 * on the high tier), with flat triangles closing convex corners inside one tier. */
export function steppedRimPlates(
	prefix: string,
	rim: ReturnType<typeof steppedRim>,
	frame: Frame,
	baseZ: number,
	p: RimLook
): Drawable[] {
	const w = (q: Vec2) => toWorld(frame, q);
	const thick = { thicknessM: p.wallThicknessM };
	const up = { ...thick, outward: [0, 0, 1] as Vec3 };
	const { edges, bands, dir } = rim;
	const lipOf = (e: RimEdge) => p.shellOffsetM * (e.high ? p.lipHighRatio : p.lipRatio);
	const walls = edges.map((e, k) =>
		acrylicWallAlong(`${prefix}-wall-${k}`, w(e.from), w(e.to), baseZ, e.top, thick)
	);
	const steps = bands.map(({ a, b, low, high }, k) =>
		acrylicPlate(
			`${prefix}-step-${k}`,
			[at(w(a), low[0]), at(w(b), low[1]), at(w(b), high[1]), at(w(a), high[0])],
			{ ...thick, outward: flat(mul(turnToWorld(frame, dir), -1)) }
		)
	);
	const lips = edges.flatMap((e, k) => {
		const next = edges[(k + 1) % edges.length];
		const n = mul(rightNormal(e.from, e.to), lipOf(e));
		const plates = [
			acrylicPlate(
				`${prefix}-lip-${k}`,
				[
					at(w(e.from), e.top[0]),
					at(w(e.to), e.top[1]),
					at(w(add(e.to, n)), e.top[1]),
					at(w(add(e.from, n)), e.top[0])
				],
				up
			)
		];
		const [t0, t1] = [sub(e.to, e.from), sub(next.to, next.from)];
		const convex = t0[0] * t1[1] - t0[1] * t1[0] > 1e-9;
		if (!convex || next.high !== e.high) return plates;
		const m = mul(rightNormal(next.from, next.to), lipOf(next));
		const corner = (q: Vec2) => at(w(q), e.top[1]);
		plates.push(
			acrylicPlate(
				`${prefix}-lip-corner-${k}`,
				[corner(e.to), corner(add(e.to, n)), corner(add(e.to, m))],
				up
			)
		);
		return plates;
	});
	return [...walls, ...steps, ...lips];
}

/** Moves each leg along its carrying edge so its centre sits at `legAtRatio`. */
export function placeLegs(
	ring: readonly Vec2[],
	legs: readonly Leg[],
	p: Pick<M1aParams, 'legAtRatio' | 'legWidthRatio'>
): Leg[] {
	const half = p.legWidthRatio / 2;
	const centre = Math.min(1 - half, Math.max(half, p.legAtRatio));
	return legs.map((leg) => {
		const from = ring[leg.edge];
		const to = ring[(leg.edge + 1) % ring.length];
		return { ...leg, a: lerp(from, to, centre - half), b: lerp(from, to, centre + half) };
	});
}

/** Arm M1-a rule: M1's own polygon shell with a pronounced asymmetric rim step. A plan step
 * line splits the rim into a low tier and a high prow tier with a canopy brim; a step face
 * closes the drop inside the shell. Legs sit off-centre on their edges so the front ramp
 * clears the core's chute side. Everything derives from the core bounds and parameters. */
export const steppedPolygonShellRule: ShellRule<M1aParams> = (core, p) => {
	const prefix = 'nest-m1a';
	const frame = readFrame(core, p.shellYawRad);
	const ring = shellRing(readLocalHalf(core, frame), p);
	const legs = placeLegs(ring, chooseLegs(ring, p), p);
	const ground = core.groundZ;
	const height = core.bounds.max[2] - ground;
	const skirt = ground + height * p.skirtRatio;
	const rimBase = core.bounds.max[2] + p.topClearanceM + p.wallThicknessM;
	const uMin = Math.min(...ring.map(([u]) => u));
	const lowTop = ([u]: Vec2) => rimBase + Math.tan(p.topSlopeRad) * (u - uMin);
	const rim = steppedRim(ring, lowTop, height * p.stepHeightRatio, p);
	const t = p.wallThicknessM;
	return [
		acrylicSlab(
			`${prefix}-apron`,
			apronRing(ring, legs, skirt - ground, p).map((q) => toWorld(frame, q)),
			ground - t,
			ground
		),
		...steppedRimPlates(prefix, rim, frame, skirt, p),
		...legs.flatMap((leg, i) => legPlates(leg, i, frame, { ground, skirt }, p, prefix))
	];
};

/** The core nested in M1-a's stepped polygon shell. */
export const nestM1a = (core: NestCore) => nest(core, steppedPolygonShellRule, m1aParams);
