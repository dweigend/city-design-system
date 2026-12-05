import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, acrylicPlateBetween, acrylicSlab } from '../NEST/acrylic';
import { round } from '../NEST/th12-shapes';
import type { Box3 } from './insert';

/** One shell edge a leg or strut hangs from: plan points a → b at height z, outward normal n. */
export type Anchor = Readonly<{ a: Vec2; b: Vec2; z: number; n: Vec2 }>;

/** Ground constants of the R2 rules, all ratios (no coordinates). */
export const groundRule = {
	/** Plan reach of a splayed leg per metre of its height. */
	legSlope: 1.25,
	/** Sideways flare of a leg's foot as a share of its anchor length. */
	legFlare: 0.25,
	/** Zig offsets of a strut's creases as shares of its reach. */
	strutZigs: [0, 0.75, 0.2, 0.95] as const,
	/** Strut reach per metre of its height. */
	strutSlope: 0.11,
	/** Baseplate margin around everything on it, as a multiple of the shell offset. */
	marginOffsets: 2,
	apronThicknessM: 0.09,
	/** Bollards as shares of the core height: radius, height. */
	bollards: [
		[0.022, 0.15, 0.0],
		[0.022, 0.16, 0.6],
		[0.026, 0.06, 1.2]
	] as const
};

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
const len = (a: Vec2) => Math.hypot(a[0], a[1]);
const at = (p: Vec2, z: number): Vec3 => [p[0], p[1], z];

/** Convex hull, counterclockwise (monotone chain). */
export function hull(points: readonly Vec2[]): Vec2[] {
	const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
	if (pts.length < 3) return pts;
	const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const lower: Vec2[] = [];
	for (const p of pts) {
		while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) lower.pop();
		lower.push(p);
	}
	const upper: Vec2[] = [];
	for (const p of [...pts].reverse()) {
		while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) upper.pop();
		upper.push(p);
	}
	return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export function insidePolygon(p: Vec2, poly: readonly Vec2[]): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** Outward offset of a convex counterclockwise polygon by moving every edge out by m. */
export function offsetConvex(poly: readonly Vec2[], m: number): Vec2[] {
	const n = poly.length;
	return poly.map((p, i) => {
		const prev = poly[(i + n - 1) % n];
		const next = poly[(i + 1) % n];
		const n0 = rightNormal(prev, p);
		const n1 = rightNormal(p, next);
		const bis = add(n0, n1);
		const k = m / Math.max(0.2, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
		return add(p, mul(bis, k));
	});
}

/** Outward normal of a counterclockwise edge. */
export function rightNormal(a: Vec2, b: Vec2): Vec2 {
	const d = sub(b, a);
	const l = len(d) || 1;
	return [d[1] / l, -d[0] / l];
}

function legPlates(prefix: string, { a, b, z, n }: Anchor, z0: number, t: number): Drawable[] {
	const reach = (z - z0) * groundRule.legSlope;
	const tangent = mul(sub(b, a), 1 / (len(sub(b, a)) || 1));
	const flare = len(sub(b, a)) * groundRule.legFlare;
	const fa = add(add(a, mul(n, reach)), mul(tangent, -flare));
	const fb = add(add(b, mul(n, reach)), mul(tangent, flare));
	const outward: Vec3 = [n[0], n[1], 1];
	return [
		acrylicPlateBetween(`${prefix}-plate`, [at(a, z), at(b, z)], [at(fa, z0), at(fb, z0)], {
			thicknessM: t,
			outward
		}),
		acrylicPlate(`${prefix}-cheek`, [at(a, z), at(fa, z0), at(a, z0)], {
			thicknessM: t,
			outward: [-tangent[0], -tangent[1], 0]
		})
	];
}

function legFeet({ a, b, z, n }: Anchor, z0: number): Vec2[] {
	const reach = (z - z0) * groundRule.legSlope;
	const flare = len(sub(b, a)) * groundRule.legFlare;
	const tangent = mul(sub(b, a), 1 / (len(sub(b, a)) || 1));
	return [add(add(a, mul(n, reach)), mul(tangent, -flare)), add(add(b, mul(n, reach)), mul(tangent, flare))];
}

function strutLevels({ a, b, z, n }: Anchor, z0: number): [Vec2, Vec2, number][] {
	const zigs = groundRule.strutZigs;
	const reach = (z - z0) * groundRule.strutSlope * zigs.length;
	return zigs.map((k, i) => {
		const shift = mul(n, reach * k);
		const h = z - ((z - z0) * i) / (zigs.length - 1);
		return [add(a, shift), add(b, shift), h];
	});
}

function strutPlates(prefix: string, anchor: Anchor, z0: number, t: number): Drawable[] {
	const levels = strutLevels(anchor, z0);
	const outward: Vec3 = [anchor.n[0], anchor.n[1], 0];
	return levels.slice(1).map((low, k) => {
		const high = levels[k];
		return acrylicPlateBetween(
			`${prefix}-${k}`,
			[at(high[0], high[2]), at(high[1], high[2])],
			[at(low[0], low[2]), at(low[1], low[2])],
			{ thicknessM: t, outward }
		);
	});
}

/** The notched baseplate, splayed legs and zig-zag struts under a shell, plus bollards on the
 * apron. The plate is the hull of the shell footprint, the ground volumes and the feet, grown by
 * a margin; each long edge gets a V notch `reentrantDepthRatio` deep that stays off the shell. */
export function groundFrame(
	args: Readonly<{
		prefix: string;
		footprint: readonly Vec2[];
		groundBoxes: readonly Box3[];
		legs: readonly Anchor[];
		struts: readonly Anchor[];
		z0: number;
		heightM: number;
		t: number;
		offsetM: number;
		reentrantDepthRatio: number;
		/** Plan direction of the apron the bollards stand on. */
		apronDir: Vec2;
	}>
): Drawable[] {
	const { prefix, footprint, groundBoxes, legs, struts, z0, t } = args;
	const boxCorners = groundBoxes.flatMap((b): Vec2[] => [
		[b[0], b[2]],
		[b[1], b[2]],
		[b[1], b[3]],
		[b[0], b[3]]
	]);
	const feet = [
		...legs.flatMap((l) => legFeet(l, z0)),
		...struts.flatMap((s) => {
			const last = strutLevels(s, z0).at(-1)!;
			return [last[0], last[1]];
		})
	];
	const protectedPoly = hull([...footprint, ...boxCorners]);
	const plate = offsetConvex(hull([...protectedPoly, ...feet]), args.offsetM * groundRule.marginOffsets);
	const notched: Vec2[] = [];
	const guard = offsetConvex(protectedPoly, args.offsetM * 0.5);
	plate.forEach((p, i) => {
		const q = plate[(i + 1) % plate.length];
		notched.push(p);
		const edge = len(sub(q, p));
		const inward = mul(rightNormal(p, q), -1);
		const mid = mul(add(p, q), 0.5);
		for (let depth = args.reentrantDepthRatio * edge * 0.5; depth > 0.05; depth /= 2) {
			const apex = add(mid, mul(inward, depth));
			const half = mul(sub(q, p), Math.min(0.18, depth / edge));
			if (insidePolygon(apex, guard)) continue;
			notched.push(sub(mid, half), apex, add(mid, half));
			break;
		}
	});
	const front = protectedPoly.reduce((best, pt) =>
		pt[0] * args.apronDir[0] + pt[1] * args.apronDir[1] > best[0] * args.apronDir[0] + best[1] * args.apronDir[1] ? pt : best
	);
	const H = args.heightM;
	const side: Vec2 = [-args.apronDir[1], args.apronDir[0]];
	const bollards = groundRule.bollards.map(([r, h, k], i) => {
		const centre = add(add(front, mul(args.apronDir, -H * 0.1)), mul(side, -H * (0.14 + 0.04 * k)));
		return round(`${prefix}-bollard-${i}`, i === 2 ? '--nest-lavender' : '--nest-sage', centre, r * H, z0, z0 + h * H);
	});
	return [
		acrylicSlab(`${prefix}-base`, notched, z0 - groundRule.apronThicknessM, z0),
		...legs.flatMap((l, i) => legPlates(`${prefix}-leg-${i}`, l, z0, t)),
		...struts.flatMap((s, i) => strutPlates(`${prefix}-strut-${i}`, s, z0, t)),
		...bollards
	];
}
