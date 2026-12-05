import type { Vec2 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicWallAlong } from './acrylic';
import { readFoldFrame, type FoldFrame, type M3Params } from './m3-frame';
import { foldApron, foldRim, rampLeg, strutLeg, type FoldLeg } from './m3-folds';
import type { ShellRule } from './types';

export type { M3Params };

/** Arm M3 parameters: one folded acrylic sheet. Six facets (two chamfered corners), four legs:
 * ramps fold off the chamfers, zig-zag struts off the plain corners (th-12.jpg). */
export const m3Params: M3Params = {
	shellOffsetM: 1.4,
	facetCount: 6,
	shellYawRad: 0,
	legCount: 4,
	topSlopeRad: 0.04,
	wallThicknessM: 0.1,
	topClearanceM: 0.5,
	skirtRatio: 0.45,
	foldAngleRad: 0.8,
	legReachRatio: 0.55,
	chamferRatio: 0.35,
	chamferClearRatio: 0.5,
	rampSplayRatio: 0.6,
	kneeRatio: 0.5,
	kneeInsetRatio: 0.5,
	strutWidthRatio: 0.15,
	footSpreadRatio: 0.9,
	peakRiseRatio: 0.08,
	rimDepthM: 0.7,
	pleatDepthM: 0.6
};

const id = 'nest-m3';
/** Legs go to corners in the order the frame chamfers them: diagonal pairs first. */
const legOrder = [0, 2, 1, 3] as const;

/** The leg folded off one corner: a ramp from its chamfer facet, or a strut from its fold. */
function cornerLeg(f: FoldFrame, corner: number, p: M3Params): FoldLeg {
	const n = f.ring.length;
	const k = f.ring.findIndex((v) => v.corner === corner && v.role !== 'pleat');
	if (f.chamfered.includes(corner))
		return rampLeg(`${id}-ramp-${corner}`, f.ring[k], f.ring[(k + 1) % n], f, p);
	const [prev, here, next] = [f.ring[(k + n - 1) % n], f.ring[k], f.ring[(k + 1) % n]];
	return strutLeg(`${id}-strut-${corner}`, prev.at, here.at, next.at, f, p);
}

/** The hood walls: one vertical plate per fold facet from the hood base to the stepped tops. */
function foldWalls(f: FoldFrame, p: M3Params): Drawable[] {
	return f.ring.map((v, i) => {
		const w = f.ring[(i + 1) % f.ring.length];
		return acrylicWallAlong(`${id}-wall-${i}`, v.at, w.at, f.hoodZ, [v.z, w.z], {
			thicknessM: p.wallThicknessM
		});
	});
}

/** Arm M3 shell rule, the folded sheet: a continuous chain of translucent plates folded around
 * the core. Wall facets rise from the hood base to a peaked top and fold back as a rim; chosen
 * corners fold on down to the ground as ramps or zig-zag struts that land on one star-shaped
 * apron. Every point derives from the core bounds, its ground and the parameters. */
export const foldedSheetRule: ShellRule<M3Params> = (core, p) => {
	const f = readFoldFrame(core, p);
	const legCorners = legOrder.slice(0, Math.max(0, Math.min(4, Math.round(p.legCount))));
	const legs = legCorners.map((corner) => cornerLeg(f, corner, p));
	const bare: Vec2[] = f.ring
		.filter((v) => v.role !== 'pleat' && !legCorners.some((c) => c === v.corner))
		.map((v) => v.at);
	return [
		foldApron(`${id}-apron`, f, [...legs.flatMap(({ feet }) => feet), ...bare], p),
		...foldWalls(f, p),
		...foldRim(`${id}-rim`, f, p),
		...legs.flatMap(({ plates }) => plates)
	];
};

/** The registry's name for the arm M3 rule. */
export const m3Shell = foldedSheetRule;
