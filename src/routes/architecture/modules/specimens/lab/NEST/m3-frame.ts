import type { Vec2 } from '../../../../../../lib/core/geometry';
import type { BaseShellParams, NestCore } from './types';

/** Arm M3 parameters: the folded-sheet keys on top of the shared shell keys. Ratios scale with
 * the core, so the same values fold a coherent sheet around any core. */
export type M3Params = BaseShellParams &
	Readonly<{
		/** Hood base height as a share of the core height; below it the sheet folds into legs. */
		skirtRatio: number;
		/** Slope of a ramp leg against the ground. */
		foldAngleRad: number;
		/** Plan reach of a strut foot beyond its corner, as a share of the hood base height. */
		legReachRatio: number;
		/** Corner cut of a chamfer facet, as a share of the shorter plan half span. */
		chamferRatio: number;
		/** Least clearance between a chamfer and a box core's corner, as a share of the offset. */
		chamferClearRatio: number;
		/** Widening of a ramp's ground edge against its fold edge. */
		rampSplayRatio: number;
		/** Knee height of a strut as a share of the hood base height. */
		kneeRatio: number;
		/** How far a strut knee folds back under the hood, as a share of the offset. */
		kneeInsetRatio: number;
		/** Strut fold width along each wall, as a share of the shorter adjacent facet. */
		strutWidthRatio: number;
		/** Strut foot width as a share of its fold width. */
		footSpreadRatio: number;
		/** Rise of chamfer and pleat peaks above the roof line, as a share of the core height. */
		peakRiseRatio: number;
		/** Width of the top rim folding back inward from the wall tops. */
		rimDepthM: number;
		/** Outward bump of a side pleat (only for more than eight facets). */
		pleatDepthM: number;
	}>;

/** One fold of the wall chain: its plan point, its top height and the corner it belongs to. */
export type FoldVertex = Readonly<{
	at: Vec2;
	z: number;
	corner: number;
	role: 'corner' | 'chamfer-in' | 'chamfer-out' | 'pleat';
}>;

/** The folded hood: a counterclockwise convex ring of vertical folds around the core. */
export type FoldFrame = Readonly<{
	center: Vec2;
	ring: readonly FoldVertex[];
	chamfered: readonly number[];
	groundZ: number;
	hoodZ: number;
	offsetM: number;
}>;

/** Corners are taken diagonal pairs first: front-left, back-right, front-right, back-left. */
const cornerOrder = [0, 2, 1, 3] as const;
const minFacets = 4;
const maxFacets = 12;

const rotate = ([x, y]: Vec2, a: number): Vec2 => [
	x * Math.cos(a) - y * Math.sin(a),
	x * Math.sin(a) + y * Math.cos(a)
];
const along = (from: Vec2, to: Vec2, d: number): Vec2 => {
	const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
	return [from[0] + ((to[0] - from[0]) * d) / len, from[1] + ((to[1] - from[1]) * d) / len];
};

/** The padded core rectangle in the yawed shell frame, counterclockwise from front-left. */
function readLocalRect(core: NestCore, p: M3Params, center: Vec2): Vec2[] {
	const { min, max } = core.bounds;
	const plan: Vec2[] = [
		[min[0], min[1]],
		[max[0], min[1]],
		[max[0], max[1]],
		[min[0], max[1]]
	];
	const local = plan.map(([x, y]) => rotate([x - center[0], y - center[1]], -p.shellYawRad));
	const g = p.shellOffsetM;
	const x0 = Math.min(...local.map(([x]) => x)) - g;
	const x1 = Math.max(...local.map(([x]) => x)) + g;
	const y0 = Math.min(...local.map(([, y]) => y)) - g;
	const y1 = Math.max(...local.map(([, y]) => y)) + g;
	return [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1]
	];
}

type LocalVertex = Omit<FoldVertex, 'z'>;

/** Walks the rectangle: each corner stays, or is cut into a chamfer facet; each side may get
 * an outward pleat at its middle. */
function foldRing(rect: Vec2[], chamfered: number[], pleated: number[], cut: number, bump: number) {
	const ring: LocalVertex[] = [];
	rect.forEach((corner, k) => {
		const prev = rect[(k + 3) % 4];
		const next = rect[(k + 1) % 4];
		if (chamfered.includes(k)) {
			ring.push({ at: along(corner, prev, cut), corner: k, role: 'chamfer-in' });
			ring.push({ at: along(corner, next, cut), corner: k, role: 'chamfer-out' });
		} else ring.push({ at: corner, corner: k, role: 'corner' });
		if (!pleated.includes(k)) return;
		const len = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
		const out: Vec2 = [(next[1] - corner[1]) / len, -(next[0] - corner[0]) / len];
		const mid = along(corner, next, len / 2);
		ring.push({ at: [mid[0] + out[0] * bump, mid[1] + out[1] * bump], corner: k, role: 'pleat' });
	});
	return ring;
}

/** Reads the folded hood of a core: the ring of folds, their stepped top heights and the hood
 * base where the legs fold off. */
export function readFoldFrame(core: NestCore, p: M3Params): FoldFrame {
	const { min, max } = core.bounds;
	const center: Vec2 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
	const rect = readLocalRect(core, p, center);
	const facets = Math.min(maxFacets, Math.max(minFacets, Math.round(p.facetCount)));
	const chamfered = cornerOrder.slice(0, Math.min(facets - minFacets, 4));
	const pleated = cornerOrder.slice(0, facets - minFacets - chamfered.length);
	const halfSpan = Math.min(rect[1][0] - rect[0][0], rect[2][1] - rect[1][1]) / 2;
	const g = p.shellOffsetM;
	const cut = Math.min(p.chamferRatio * halfSpan, g * (2 - Math.SQRT2 * p.chamferClearRatio));
	const coreHeight = max[2] - core.groundZ;
	const roofZ = max[2] + p.topClearanceM + p.wallThicknessM;
	const slope = Math.tan(p.topSlopeRad);
	const ring = foldRing(rect, chamfered, pleated, cut, p.pleatDepthM).map(
		({ at, corner, role }): FoldVertex => {
			const peak = role === 'corner' ? 0 : p.peakRiseRatio * coreHeight;
			const z = roofZ + peak + Math.max(0, slope) * (at[0] - rect[0][0]);
			const lean = Math.max(0, -slope) * (rect[1][0] - at[0]);
			const world = rotate(at, p.shellYawRad);
			return {
				at: [center[0] + world[0], center[1] + world[1]],
				z: z + lean,
				corner,
				role
			};
		}
	);
	return {
		center,
		ring,
		chamfered,
		groundZ: core.groundZ,
		hoodZ: core.groundZ + p.skirtRatio * coreHeight,
		offsetM: g
	};
}
