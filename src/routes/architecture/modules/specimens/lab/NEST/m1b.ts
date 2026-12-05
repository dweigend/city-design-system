import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicPlateBetween, acrylicSlab, acrylicWallRing } from './acrylic';
import {
	add,
	apronRing,
	at,
	chooseLegs,
	flat,
	foldKick,
	legFeet,
	legPlates,
	miter,
	mul,
	readFrame,
	readLocalHalf,
	rightNormal,
	shellRing,
	toWorld,
	turnToWorld,
	type Frame,
	type Leg
} from './m1';
import { m1aParams, placeLegs, steppedRim, steppedRimPlates, type M1aParams } from './m1a';
import { nest, type NestCore, type ShellRule } from './types';

/** Arm M1-b parameters: M1-a plus a tight lower skirt, canted transition walls to an
 * overhanging, shifted upper ring, and a zig-zag strut leg. */
export type M1bParams = M1aParams &
	Readonly<{
		/** Top of the tight lower skirt as a share of the core height. */
		waistRatio: number;
		/** Height of the canted transition band as a share of the core height. */
		transitionHeightRatio: number;
		/** Overhang of the upper ring beyond the skirt as a share of the shorter half side. */
		overhangRatio: number;
		/** Sideways shift of the upper ring as a share of the overhang (below 1 keeps it out). */
		overhangShiftRatio: number;
		/** Plan direction of that shift in the shell frame. */
		overhangShiftAngleRad: number;
		/** Number of creases in the zig-zag strut leg. */
		zigCount: number;
		/** Outward swing of the strut's outer creases as a share of its inward kick. */
		zigOutRatio: number;
	}>;

export const m1bParams: M1bParams = {
	...m1aParams,
	shellOffsetM: 0.8,
	facetCount: 7,
	legCount: 2,
	legPhaseRad: Math.PI,
	legAtRatio: 0.5,
	legWidthRatio: 0.6,
	legFlareRatio: 0.35,
	legSlopeRad: 0.8,
	skirtRatio: 0.24,
	stepAngleRad: Math.PI / 2 - 0.3,
	stepOffsetRatio: -0.05,
	stepHeightRatio: 0.2,
	lipHighRatio: 0.9,
	waistRatio: 0.5,
	transitionHeightRatio: 0.12,
	overhangRatio: 0.2,
	overhangShiftRatio: 0.6,
	overhangShiftAngleRad: -Math.PI / 2 - 0.5,
	zigCount: 3,
	zigOutRatio: 0.8
};

/** Plates of a zig-zag strut: from the skirt edge down through alternating inward and outward
 * creases to the same feet a folded leg stands on. */
function zigzagPlates(
	prefix: string,
	leg: Leg,
	index: number,
	frame: Frame,
	z: Readonly<{ ground: number; skirt: number }>,
	p: M1bParams
): Drawable[] {
	const w = (q: Vec2) => toWorld(frame, q);
	const outward = flat(turnToWorld(frame, leg.n));
	const kick = foldKick(p);
	const count = Math.max(1, Math.round(p.zigCount));
	const levels: [Vec3, Vec3][] = [[at(w(leg.a), z.skirt), at(w(leg.b), z.skirt)]];
	for (let k = 1; k <= count; k++) {
		const shift = mul(leg.n, k % 2 === 1 ? -kick : kick * p.zigOutRatio);
		const h = z.skirt - ((z.skirt - z.ground) * k) / (count + 1);
		levels.push([at(w(add(leg.a, shift)), h), at(w(add(leg.b, shift)), h)]);
	}
	const [fa, fb] = legFeet(leg, z.skirt - z.ground, p);
	levels.push([at(w(fa), z.ground), at(w(fb), z.ground)]);
	return levels.slice(1).map((low, k) =>
		acrylicPlateBetween(`${prefix}-leg-${index}-zig-${k}`, levels[k], low, {
			thicknessM: p.wallThicknessM,
			outward
		})
	);
}

/** Arm M1-b rule: a topology mutation of M1. A tight notched skirt hovers over the ground;
 * canted transition walls fold out to a larger upper ring, shifted for an asymmetric
 * overhang, whose rim steps between two tiers. A wide splayed ramp and a zig-zag strut on
 * opposite flanks reach a notched ground apron. Everything derives from the core bounds. */
export const cantedOverhangShellRule: ShellRule<M1bParams> = (core, p) => {
	const prefix = 'nest-m1b';
	const frame = readFrame(core, p.shellYawRad);
	const half = readLocalHalf(core, frame);
	const lower = shellRing(half, p);
	const legs = placeLegs(lower, chooseLegs(lower, p), p);
	const ground = core.groundZ;
	const height = core.bounds.max[2] - ground;
	const skirt = ground + height * p.skirtRatio;
	const waist = ground + height * p.waistRatio;
	const transition = waist + height * p.transitionHeightRatio;
	const t = p.wallThicknessM;
	const short = Math.min(...half) + p.shellOffsetM + t;
	const overhang = short * p.overhangRatio;
	const shiftM = overhang * Math.min(1, p.overhangShiftRatio);
	const shift = mul([Math.cos(p.overhangShiftAngleRad), Math.sin(p.overhangShiftAngleRad)], shiftM);
	const upper = lower.map((_, i) => add(miter(lower, i, overhang), shift));
	const rimBase = core.bounds.max[2] + p.topClearanceM + t;
	const uMin = Math.min(...upper.map(([u]) => u));
	const lowTop = ([u]: Vec2) => rimBase + Math.tan(p.topSlopeRad) * (u - uMin);
	const rim = steppedRim(upper, lowTop, height * p.stepHeightRatio, p);
	const w = (q: Vec2) => toWorld(frame, q);
	const cants = lower.map((from, i) => {
		const j = (i + 1) % lower.length;
		const outward = flat(turnToWorld(frame, rightNormal(from, lower[j])));
		return acrylicPlate(
			`${prefix}-cant-${i}`,
			[
				at(w(from), waist),
				at(w(lower[j]), waist),
				at(w(upper[j]), transition),
				at(w(upper[i]), transition)
			],
			{ thicknessM: t, outward }
		);
	});
	const z = { ground, skirt };
	return [
		acrylicSlab(
			`${prefix}-apron`,
			apronRing(lower, legs, skirt - ground, p).map(w),
			ground - t,
			ground
		),
		...acrylicWallRing(`${prefix}-skirt`, lower.map(w), skirt, waist, { thicknessM: t }),
		...cants,
		...steppedRimPlates(`${prefix}-upper`, rim, frame, transition, p),
		...legs.flatMap((leg, i) =>
			leg.kind === 'ramp'
				? legPlates(leg, i, frame, z, p, prefix)
				: zigzagPlates(prefix, leg, i, frame, z, p)
		)
	];
};

/** The core nested in M1-b's canted overhang shell. */
export const nestM1b = (core: NestCore) => nest(core, cantedOverhangShellRule, m1bParams);
