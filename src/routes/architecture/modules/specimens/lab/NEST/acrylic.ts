import {
	crossProduct,
	displacement,
	dotProduct,
	readLoopAreaVector,
	scaled,
	sum,
	unitVector,
	type Vec2,
	type Vec3
} from '../../../../../../lib/core/geometry';
import type { Shape } from '../../../../../../lib/core/object';
import type { Drawable } from '../../../../../../lib/scene/surface';

type Token = `--${string}`;
type AlphaToken = `--alpha-${string}`;

/** The look of clear-frosted cut Perspex: a pale translucent fill on the glass finish (no depth
 * write, no polygon offset, double-sided) and a crisp silver line on every cut edge. */
export type AcrylicStyle = Readonly<{
	fill: Token;
	opacity: AlphaToken;
	edge: Token;
	edgeWidthPx: number;
	edgeOpacity: number;
	/** Share of the edge opacity kept where the core hides the edge. */
	hiddenEdge: number;
	/** Share of the edge opacity the farthest edge loses. */
	recede: number;
}>;

/** NEST acrylic defaults; every shell arm starts here and overrides single keys. */
export const acrylicDefaults: AcrylicStyle = {
	fill: '--nest-acrylic',
	opacity: '--alpha-nest-acrylic',
	edge: '--nest-acrylic-edge',
	edgeWidthPx: 1.4,
	edgeOpacity: 0.95,
	hiddenEdge: 0.4,
	recede: 0.25
};

/** How a planar outline becomes a thick plate. The outline is the outer face; the plate grows
 * by `thicknessM` against its normal (right-hand winding), or straddles the outline when
 * `centered`. `outward` flips the winding so the outer face looks along that direction. */
export type AcrylicPlateOptions = Readonly<{
	thicknessM: number;
	outward?: Vec3;
	centered?: boolean;
	style?: Partial<AcrylicStyle>;
}>;

const degenerateArea = 1e-9;

/** Unit normal of a planar loop by its area vector (right-hand winding). */
export function readLoopNormal(loop: readonly Vec3[]): Vec3 {
	return unitVector(readLoopAreaVector(loop));
}

function cross2(a: Vec2, b: Vec2, c: Vec2) {
	return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function insideTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2) {
	return cross2(a, b, p) >= 0 && cross2(b, c, p) >= 0 && cross2(c, a, p) >= 0;
}

/** Ear-clips a counterclockwise simple ring into index triples; collinear vertices are skipped. */
function triangulateRing(ring: readonly Vec2[]): [number, number, number][] {
	const open = ring.map((_, index) => index);
	const triangles: [number, number, number][] = [];
	while (open.length > 3) {
		let clipped = false;
		let flat = -1;
		for (let k = 0; k < open.length; k++) {
			const [i0, i1, i2] = [
				open[(k + open.length - 1) % open.length],
				open[k],
				open[(k + 1) % open.length]
			];
			const turn = cross2(ring[i0], ring[i1], ring[i2]);
			if (Math.abs(turn) <= degenerateArea) flat = k;
			if (turn <= degenerateArea) continue;
			const blocked = open.some(
				(j) =>
					j !== i0 && j !== i1 && j !== i2 && insideTriangle(ring[j], ring[i0], ring[i1], ring[i2])
			);
			if (blocked) continue;
			triangles.push([i0, i1, i2]);
			open.splice(k, 1);
			clipped = true;
			break;
		}
		if (clipped) continue;
		if (flat < 0) throw new RangeError('Acrylic outline is not a simple planar polygon');
		open.splice(flat, 1);
	}
	if (open.length === 3) triangles.push([open[0], open[1], open[2]]);
	return triangles;
}

/** Projects a planar loop into its own 2D frame, counterclockwise about `normal`. */
function planarRing(loop: readonly Vec3[], normal: Vec3): Vec2[] {
	const u = unitVector(displacement(loop[0], loop[1]));
	const v = crossProduct(normal, u);
	return loop.map((point) => {
		const d = displacement(loop[0], point);
		return [dotProduct(d, u), dotProduct(d, v)];
	});
}

function orient(loop: readonly Vec3[], outward?: Vec3): readonly Vec3[] {
	if (!outward) return loop;
	return dotProduct(readLoopNormal(loop), outward) < 0 ? [...loop].reverse() : loop;
}

/** A thick plate mesh from a planar simple outline: outer face, inner face and side quads,
 * each wound so its normal points out of the plate. Also returns the cut-edge segments. */
export function thickPlate(
	outline: readonly Vec3[],
	thicknessM: number,
	{ outward, centered = false }: Pick<AcrylicPlateOptions, 'outward' | 'centered'> = {}
): Readonly<{ shape: Shape; edges: number[] }> {
	const loop = orient(outline, outward);
	const normal = readLoopNormal(loop);
	const shift = centered ? thicknessM / 2 : 0;
	const outer = loop.map((point) => sum(point, scaled(normal, shift)));
	const inner = outer.map((point) => sum(point, scaled(normal, -thicknessM)));
	const n = outer.length;
	const caps = triangulateRing(planarRing(loop, normal));
	const indices: number[] = [];
	for (const [a, b, c] of caps) indices.push(a, b, c, c + n, b + n, a + n);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		indices.push(i, j + n, j, i, i + n, j + n);
	}
	const edges: number[] = [];
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		edges.push(...outer[i], ...outer[j], ...inner[i], ...inner[j], ...outer[i], ...inner[i]);
	}
	return {
		shape: { kind: 'mesh', positions: [...outer, ...inner].flat(), indices },
		edges
	};
}

function acrylicSurface(style: Partial<AcrylicStyle> = {}) {
	const look = { ...acrylicDefaults, ...style };
	return {
		color: look.fill,
		finish: 'glass',
		opacity: look.opacity,
		stroke: {
			color: look.edge,
			width: look.edgeWidthPx,
			opacity: look.edgeOpacity,
			hidden: look.hiddenEdge,
			recede: look.recede
		}
	} as const;
}

/** A thick acrylic plate from any planar simple polygon (wall panel, facet, roof plane). */
export function acrylicPlate(
	id: string,
	outline: readonly Vec3[],
	options: AcrylicPlateOptions
): Drawable {
	const { shape, edges } = thickPlate(outline, options.thicknessM, options);
	return { id, shape, strokeSegments: edges, ...acrylicSurface(options.style) };
}

/** A thick acrylic plate spanning two 3D segments `a` and `b` (outline a0 → a1 → b1 → b0). */
export function acrylicPlateBetween(
	id: string,
	a: readonly [Vec3, Vec3],
	b: readonly [Vec3, Vec3],
	options: AcrylicPlateOptions
): Drawable {
	return acrylicPlate(id, [a[0], a[1], b[1], b[0]], options);
}

/** A vertical acrylic wall standing on the plan line `from → to`. Its outer face lies on the line
 * and faces right of the travel direction, so walls along a counterclockwise ring face out.
 * Top heights may differ at both ends for sloped walls. */
export function acrylicWallAlong(
	id: string,
	from: Vec2,
	to: Vec2,
	baseZ: number,
	topZ: number | readonly [number, number],
	options: AcrylicPlateOptions
): Drawable {
	const [top0, top1] = typeof topZ === 'number' ? [topZ, topZ] : topZ;
	return acrylicPlate(
		id,
		[
			[from[0], from[1], baseZ],
			[to[0], to[1], baseZ],
			[to[0], to[1], top1],
			[from[0], from[1], top0]
		],
		options
	);
}

/** One acrylic wall per edge of a counterclockwise plan ring, outer faces on the ring.
 * `topZ` gives one height for all corners or one per ring vertex. */
export function acrylicWallRing(
	id: string,
	ring: readonly Vec2[],
	baseZ: number,
	topZ: number | readonly number[],
	options: AcrylicPlateOptions
): Drawable[] {
	const top = (i: number) => (typeof topZ === 'number' ? topZ : topZ[i]);
	return ring.map((from, i) => {
		const j = (i + 1) % ring.length;
		return acrylicWallAlong(`${id}-wall-${i}`, from, ring[j], baseZ, [top(i), top(j)], options);
	});
}

/** A horizontal acrylic slab (ground apron, lid) on any simple plan polygon between two heights. */
export function acrylicSlab(
	id: string,
	polygon: readonly Vec2[],
	baseZ: number,
	topZ: number,
	style?: Partial<AcrylicStyle>
): Drawable {
	return acrylicPlate(
		id,
		polygon.map(([x, y]): Vec3 => [x, y, topZ]),
		{ thicknessM: topZ - baseZ, outward: [0, 0, 1], ...(style && { style }) }
	);
}
