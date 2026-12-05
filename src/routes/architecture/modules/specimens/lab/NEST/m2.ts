import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicSlab, acrylicWallRing } from './acrylic';
import {
	collapseFacets,
	convexHull,
	convexOverlap,
	edgeNormal,
	grownRect,
	insetRing,
	plan,
	rayDepth,
	rectCorners,
	supportPolygon,
	type PlanRect
} from './m2-plan';
import type { BaseShellParams, NestCore, NestCoreVolume, ShellRule } from './types';

/** Arm M2 parameters: the derived offset hull. Every shell length is a share of these keys and
 * of the core; no world coordinate is placed by hand. */
export type M2Params = BaseShellParams &
	Readonly<{
		/** Height of the hull walls' base as a share of the core height; below it the legs fold out. */
		skirtHeightRatio: number;
		/** Plan reach of each leg foot beyond its hull corner. */
		legSplayM: number;
		/** Length of each leg arm along the two hull edges meeting at the corner. */
		legArmM: number;
		/** Cap of a leg arm as a share of its edge length. */
		legArmMaxRatio: number;
		/** Arm and splay scales tried in turn until a leg clears the low core volumes. */
		legShrinkSteps: readonly number[];
		/** Clear plan gap between a leg and any core volume below the skirt. */
		legClearanceM: number;
		/** Width of the polygonal lip at the top rim and of the ledge at the skirt. */
		lipWidthM: number;
		/** A bay at least this deep between hull and core becomes one concave recess. */
		recessMinDepthM: number;
		/** Recess width as a share of its hull edge. */
		recessWidthRatio: number;
		/** Cap of the recess depth as a share of the smaller plan extent of the hull. */
		recessMaxDepthRatio: number;
		/** Plan margin of the ground apron around core, legs and hull. */
		apronMarginM: number;
		apronFacetCount: number;
		apronThicknessM: number;
	}>;

export const m2Params: M2Params = {
	shellOffsetM: 0.9,
	facetCount: 6,
	shellYawRad: 0.05,
	legCount: 4,
	topSlopeRad: 0.06,
	wallThicknessM: 0.12,
	topClearanceM: 0.6,
	skirtHeightRatio: 0.45,
	legSplayM: 2.1,
	legArmM: 2.4,
	legArmMaxRatio: 0.3,
	legShrinkSteps: [1, 0.7, 0.45],
	legClearanceM: 0.25,
	lipWidthM: 0.4,
	recessMinDepthM: 0.9,
	recessWidthRatio: 0.36,
	recessMaxDepthRatio: 0.3,
	apronMarginM: 0.5,
	apronFacetCount: 8,
	apronThicknessM: 0.08
};

const { sub, add, mul, dot, unit } = plan;
const id = (part: string) => `nest-m2-${part}`;

const footprint = ({ box }: NestCoreVolume): PlanRect => ({
	min: [box.min[0], box.min[1]],
	max: [box.max[0], box.max[1]]
});

const rotate = ([x, y]: Vec2, angle: number): Vec2 => [
	x * Math.cos(angle) - y * Math.sin(angle),
	x * Math.sin(angle) + y * Math.cos(angle)
];

/** A crisp low-facet convex hull around points: hull, facet collapse, facet normals turned by
 * the yaw, then pushed out to clear every point by `offset`. */
function derivedHull(points: readonly Vec2[], facets: number, yaw: number, offset: number) {
	const facetRing = collapseFacets(convexHull(points), facets);
	const normals = facetRing.map((v, i) =>
		rotate(edgeNormal(v, facetRing[(i + 1) % facetRing.length]), yaw)
	);
	return supportPolygon(normals, points, offset);
}

type Leg = Readonly<{ corner: Vec2; armA: Vec2; armB: Vec2; foot: Vec2; out: Vec2 }>;

function legAt(ring: readonly Vec2[], i: number, p: M2Params, scale: number): Leg {
	const n = ring.length;
	const [prev, corner, next] = [ring[(i - 1 + n) % n], ring[i], ring[(i + 1) % n]];
	const arm = (to: Vec2) => {
		const span = Math.hypot(...sub(to, corner));
		return add(
			corner,
			mul(unit(sub(to, corner)), Math.min(p.legArmM, span * p.legArmMaxRatio) * scale)
		);
	};
	const out = unit(add(edgeNormal(prev, corner), edgeNormal(corner, next)));
	return {
		corner,
		armA: arm(prev),
		armB: arm(next),
		foot: add(corner, mul(out, p.legSplayM * scale)),
		out
	};
}

/** Picks up to `legCount` hull corners, farthest from the core centre first, that keep apart
 * from each other and clear of every low core volume; a blocked leg is tried smaller. */
function pickLegs(ring: readonly Vec2[], low: readonly PlanRect[], centre: Vec2, p: M2Params) {
	const legs: Leg[] = [];
	const minTurn = (Math.PI / Math.max(1, p.legCount)) * 1.1;
	const byReach = ring
		.map((v, i) => ({ i, reach: Math.hypot(...sub(v, centre)) }))
		.sort((a, b) => b.reach - a.reach || a.i - b.i);
	const clearOf = (leg: Leg) =>
		[
			[leg.armA, leg.corner, leg.foot],
			[leg.corner, leg.armB, leg.foot]
		].every((plate) => low.every((r) => !convexOverlap(plate, rectCorners(r))));
	const apartFrom = (leg: Leg) =>
		legs.every((other) => {
			const d = Math.abs(
				Math.atan2(leg.out[1], leg.out[0]) - Math.atan2(other.out[1], other.out[0])
			);
			return Math.min(d, 2 * Math.PI - d) >= minTurn;
		});
	for (const { i } of byReach) {
		if (legs.length >= p.legCount) break;
		const leg = p.legShrinkSteps
			.map((scale) => legAt(ring, i, p, scale))
			.find((candidate) => apartFrom(candidate) && clearOf(candidate));
		if (leg) legs.push(leg);
	}
	return legs;
}

/** Cuts one rectangular recess into the hull edge facing the deepest bay of the core. */
function recessDeepestBay(ring: readonly Vec2[], upper: readonly PlanRect[], p: M2Params) {
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	const extent = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
	const cap = extent * p.recessMaxDepthRatio;
	const walls = upper.map((r) => grownRect(r, p.shellOffsetM + p.wallThicknessM));
	let best: { i: number; depth: number; s: [number, number] } | undefined;
	ring.forEach((a, i) => {
		const b = ring[(i + 1) % ring.length];
		const length = Math.hypot(...sub(b, a));
		const half = (length * p.recessWidthRatio) / 2;
		const s: [number, number] = [length / 2 - half, length / 2 + half];
		const dir = unit(sub(b, a));
		const inward = mul(edgeNormal(a, b), -1);
		const samples = Array.from({ length: 9 }, (_, k) => s[0] + ((s[1] - s[0]) * k) / 8);
		const depth = Math.min(
			cap,
			...samples.map((t) => rayDepth(add(a, mul(dir, t)), inward, walls))
		);
		if (depth >= p.recessMinDepthM && depth > (best?.depth ?? 0)) best = { i, depth, s };
	});
	if (!best) return [...ring];
	const { i, depth, s } = best;
	const a = ring[i];
	const b = ring[(i + 1) % ring.length];
	const dir = unit(sub(b, a));
	const inward = mul(edgeNormal(a, b), -depth);
	const [p0, p1] = [add(a, mul(dir, s[0])), add(a, mul(dir, s[1]))];
	return [...ring.slice(0, i + 1), p0, add(p0, inward), add(p1, inward), p1, ...ring.slice(i + 1)];
}

/** A horizontal or sloped rim band between a ring and its inset, one plate per edge. */
function rimBand(
	name: string,
	ring: readonly Vec2[],
	width: number,
	heightAt: (point: Vec2) => number,
	thickness: number
): Drawable[] {
	const inner = insetRing(ring, width);
	const lift = (point: Vec2): Vec3 => [point[0], point[1], heightAt(point)];
	return ring.map((from, i) => {
		const j = (i + 1) % ring.length;
		return acrylicPlate(
			id(`${name}-${i}`),
			[lift(from), lift(ring[j]), lift(inner[j]), lift(inner[i])],
			{ thicknessM: thickness, outward: [0, 0, 1] }
		);
	});
}

function legPlates(legs: readonly Leg[], skirtZ: number, groundZ: number, t: number): Drawable[] {
	const at = (point: Vec2, z: number): Vec3 => [point[0], point[1], z];
	return legs.flatMap((leg, k) => {
		const outward: Vec3 = [leg.out[0], leg.out[1], 0.6];
		const foot = at(leg.foot, groundZ);
		const corner = at(leg.corner, skirtZ);
		return [
			acrylicPlate(id(`leg-${k}-a`), [at(leg.armA, skirtZ), corner, foot], {
				thicknessM: t,
				outward
			}),
			acrylicPlate(id(`leg-${k}-b`), [corner, at(leg.armB, skirtZ), foot], {
				thicknessM: t,
				outward
			})
		];
	});
}

/** Arm M2, the derived offset hull: the shell follows the core. Its plan is the convex hull of
 * the upper core volumes, collapsed to a few crisp facets, turned by the yaw, offset to clear
 * the core and notched once where the core leaves a deep bay. Walls rise from the skirt to a
 * sloped polygonal lip; V-folded legs fold out of the farthest corners down to a derived
 * ground apron. Everything follows from the core and the parameters, so the rule transfers. */
export const derivedOffsetHullRule: ShellRule<M2Params> = (core: NestCore, p: M2Params) => {
	const { min, max } = core.bounds;
	const t = p.wallThicknessM;
	const skirtZ = core.groundZ + (max[2] - core.groundZ) * p.skirtHeightRatio;
	const upper = core.volumes.filter(({ box }) => box.max[2] > skirtZ).map(footprint);
	const low = core.volumes.filter(({ box }) => box.min[2] < skirtZ).map(footprint);
	const centre: Vec2 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];

	const hull = derivedHull(
		upper.flatMap(rectCorners),
		p.facetCount,
		p.shellYawRad,
		p.shellOffsetM + t
	);
	const legs = pickLegs(
		hull,
		low.map((r) => grownRect(r, p.legClearanceM)),
		centre,
		p
	);
	const ring = recessDeepestBay(hull, upper, p);

	const slopeDir = rotate([0, 1], p.shellYawRad);
	const lowest = Math.min(...ring.map((v) => dot(v, slopeDir)));
	const topZ = max[2] + p.topClearanceM;
	const topAt = (v: Vec2) => topZ + Math.tan(p.topSlopeRad) * (dot(v, slopeDir) - lowest);

	const apronPoints = [
		...core.volumes.map(footprint).flatMap(rectCorners),
		...hull,
		...legs.map(({ foot }) => foot)
	];
	const apron = derivedHull(apronPoints, p.apronFacetCount, p.shellYawRad, p.apronMarginM);

	return [
		acrylicSlab(id('apron'), apron, core.groundZ - p.apronThicknessM, core.groundZ),
		...acrylicWallRing(id('hull'), ring, skirtZ, ring.map(topAt), { thicknessM: t }),
		...rimBand('lip', ring, p.lipWidthM, topAt, t),
		...rimBand('ledge', ring, p.lipWidthM, () => skirtZ, t),
		...legPlates(legs, skirtZ, core.groundZ, t)
	];
};

/** Arm M2 shell rule, as the registry reads it. */
export const m2Shell: ShellRule<M2Params> = derivedOffsetHullRule;
