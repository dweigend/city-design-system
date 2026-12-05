import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicSlab } from './acrylic';
import type { FoldFrame, FoldVertex, M3Params } from './m3-frame';

const add = (a: Vec2, b: Vec2, s = 1): Vec2 => [a[0] + b[0] * s, a[1] + b[1] * s];
const unit = ([x, y]: Vec2): Vec2 => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
const at3 = ([x, y]: Vec2, z: number): Vec3 => [x, y, z];

/** A leg folded off the hood: its plates and the plan points where it meets the apron. */
export type FoldLeg = Readonly<{ plates: Drawable[]; feet: Vec2[] }>;

/** A chamfer facet's lower edge folds straight on as a splayed ramp down to the ground. */
export function rampLeg(id: string, a: FoldVertex, b: FoldVertex, f: FoldFrame, p: M3Params) {
	const e = unit([b.at[0] - a.at[0], b.at[1] - a.at[1]]);
	const out: Vec2 = [e[1], -e[0]];
	const reach = (f.hoodZ - f.groundZ) / Math.tan(p.foldAngleRad);
	const mid: Vec2 = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2];
	const half: Vec2 = [
		(a.at[0] - mid[0]) * (1 + p.rampSplayRatio),
		(a.at[1] - mid[1]) * (1 + p.rampSplayRatio)
	];
	const foot = add(mid, out, reach);
	const feet = [add(foot, half), add(foot, half, -1)];
	const outline = [
		at3(a.at, f.hoodZ),
		at3(b.at, f.hoodZ),
		at3(feet[1], f.groundZ),
		at3(feet[0], f.groundZ)
	];
	const plate = acrylicPlate(id, outline, {
		thicknessM: p.wallThicknessM,
		outward: [out[0], out[1], 1]
	});
	return { plates: [plate], feet } satisfies FoldLeg;
}

/** A plain corner folds down as a V crease back in under the hood to a knee, then zig-zags out
 * to a splayed triangular foot. */
export function strutLeg(id: string, prev: Vec2, c: Vec2, next: Vec2, f: FoldFrame, p: M3Params) {
	const span = Math.min(
		Math.hypot(prev[0] - c[0], prev[1] - c[1]),
		Math.hypot(next[0] - c[0], next[1] - c[1])
	);
	const width = p.strutWidthRatio * span;
	const toPrev = unit([prev[0] - c[0], prev[1] - c[1]]);
	const toNext = unit([next[0] - c[0], next[1] - c[1]]);
	const out = unit([-(toPrev[0] + toNext[0]), -(toPrev[1] + toNext[1])]);
	const side: Vec2 = [-out[1], out[0]];
	const rise = f.hoodZ - f.groundZ;
	const knee = at3(add(c, out, -p.kneeInsetRatio * f.offsetM), f.groundZ + p.kneeRatio * rise);
	const foot = add(c, out, p.legReachRatio * rise);
	const spread = (p.footSpreadRatio * width) / 2;
	const feet = [add(foot, side, -spread), add(foot, side, spread)];
	const top = at3(c, f.hoodZ);
	const options = { thicknessM: p.wallThicknessM, outward: [out[0], out[1], 0] as Vec3 };
	const plates = [
		acrylicPlate(`${id}-a`, [at3(add(c, toPrev, width), f.hoodZ), top, knee], options),
		acrylicPlate(`${id}-b`, [top, at3(add(c, toNext, width), f.hoodZ), knee], options),
		acrylicPlate(`${id}-foot`, [knee, at3(feet[0], f.groundZ), at3(feet[1], f.groundZ)], {
			...options,
			outward: [out[0], out[1], 1]
		})
	];
	return { plates, feet } satisfies FoldLeg;
}

/** Inward miter of every ring vertex at the rim depth (convex counterclockwise ring). */
function rimMiters(ring: readonly FoldVertex[], depth: number): Vec2[] {
	const inward = ring.map((v, i) => {
		const w = ring[(i + 1) % ring.length];
		const e = unit([w.at[0] - v.at[0], w.at[1] - v.at[1]]);
		return [-e[1], e[0]] as Vec2;
	});
	return ring.map((_, i) => {
		const a = inward[(i + ring.length - 1) % ring.length];
		const b = inward[i];
		const bis = unit([a[0] + b[0], a[1] + b[1]]);
		const s = depth / (bis[0] * a[0] + bis[1] * a[1]);
		return [bis[0] * s, bis[1] * s];
	});
}

/** The top rim: each wall's top edge folds back inward as a flat band in the plane of that
 * edge, so a sloped or peaked wall top keeps a planar, mitred return. */
export function foldRim(id: string, f: FoldFrame, p: M3Params): Drawable[] {
	const miters = rimMiters(f.ring, p.rimDepthM);
	return f.ring.map((v, i) => {
		const j = (i + 1) % f.ring.length;
		const w = f.ring[j];
		const e: Vec2 = [w.at[0] - v.at[0], w.at[1] - v.at[1]];
		const len2 = e[0] * e[0] + e[1] * e[1];
		const lift = (q: Vec2) => {
			const s = ((q[0] - v.at[0]) * e[0] + (q[1] - v.at[1]) * e[1]) / len2;
			return at3(q, v.z + s * (w.z - v.z));
		};
		const outline = [
			at3(v.at, v.z),
			at3(w.at, w.z),
			lift(add(w.at, miters[j])),
			lift(add(v.at, miters[i]))
		];
		return acrylicPlate(`${id}-${i}`, outline, {
			thicknessM: p.wallThicknessM,
			outward: [0, 0, 1]
		});
	});
}

/** The ground apron: a star polygon through every leg foot and the hood folds of legless
 * corners, sorted around the core centre. */
export function foldApron(id: string, f: FoldFrame, points: readonly Vec2[], p: M3Params) {
	const angle = ([x, y]: Vec2) => Math.atan2(y - f.center[1], x - f.center[0]);
	const ring = [...points].sort((a, b) => angle(a) - angle(b));
	const distinct = ring.filter((q, i) => i === 0 || angle(q) - angle(ring[i - 1]) > 1e-9);
	return acrylicSlab(id, distinct, f.groundZ - p.wallThicknessM, f.groundZ);
}
