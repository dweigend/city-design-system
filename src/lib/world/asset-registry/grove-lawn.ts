import { triangulateD, TriangulateResult } from 'clipper2-ts';
import { defaults } from '../../../config/grove';
import { isSimplePolygon, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';

type LawnSite = Readonly<{
	outline: readonly Vec2[];
	holes?: readonly (readonly Vec2[])[];
	groundAt: (point: Vec2) => number;
	breaks?: (points: readonly Vec2[]) => readonly ((point: Vec2) => number)[];
}>;

function clipHalf(polygon: readonly Vec2[], split: (point: Vec2) => number, keepPositive: boolean) {
	const kept: Vec2[] = [];
	const inside = (value: number) => (keepPositive ? value >= 0 : value <= 0);
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % polygon.length];
		const sa = split(a);
		const sb = split(b);
		if (inside(sa)) kept.push(a);
		if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) {
			const t = sa / (sa - sb);
			kept.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return kept.length >= 3 && Math.abs(measurePolygon(kept).area) > Number.EPSILON ? [kept] : [];
}

function splitRingByBreaks(ring: readonly Vec2[], breaks: NonNullable<LawnSite['breaks']>) {
	let pieces: readonly (readonly Vec2[])[] = [ring];
	for (const split of breaks(ring)) {
		pieces = pieces.flatMap((poly) => {
			const signs = poly.map(split);
			if (signs.every((s) => s >= 0) || signs.every((s) => s <= 0)) return [poly];
			return [...clipHalf(poly, split, true), ...clipHalf(poly, split, false)];
		});
	}
	return pieces.flatMap((poly) =>
		poly.slice(1, -1).map((_, i): readonly Vec2[] => [poly[0], poly[i + 1], poly[i + 2]])
	);
}

export function validateGrovePlan({ outline, holes = [] }: LawnSite) {
	if (!isSimplePolygon(outline, holes))
		throw new RangeError('Grove boundaries must form simple rings with disjoint interior holes');
}

export type LawnTriangle = readonly [Vec3, Vec3, Vec3];

export function buildGroveLawn(
	site: LawnSite,
	groveLawnLiftM: number
): Readonly<{ shape: MeshShape; triangles: readonly LawnTriangle[] }> {
	const contours = [site.outline, ...(site.holes ?? [])];
	const { solution, result } = triangulateD(
		contours.map((ring) => ring.map(([x, y]) => ({ x, y }))),
		defaults.groveLawnPrecision
	);
	if (result !== TriangulateResult.success) throw new RangeError('Cannot triangulate grove lawn');
	const positions: number[] = [];
	const indices: number[] = [];
	const triangles: LawnTriangle[] = [];
	// Exact arithmetic: XYZ triples and independent triangulated faces.
	for (const triangle of solution) {
		const base = triangle.map(({ x, y }): Vec2 => [x, y]);
		const rings = site.breaks ? splitRingByBreaks(base, site.breaks) : [base];
		for (const sub of rings) {
			const ring = measurePolygon(sub).area < 0 ? sub.toReversed() : sub;
			const vertices = ring.map(([x, y]): Vec3 => [x, y, site.groundAt([x, y])]);
			triangles.push([vertices[0], vertices[1], vertices[2]]);
			for (const [x, y, z] of vertices) {
				indices.push(positions.length / 3);
				positions.push(x, y, z + groveLawnLiftM);
			}
		}
	}
	return { shape: { kind: 'mesh', positions, indices }, triangles };
}

export function readLawnElevation(
	triangles: readonly LawnTriangle[],
	[x, y]: Vec2,
	fallback: number
): number {
	let bestMargin = -Infinity;
	let bestElevation = fallback;
	for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles) {
		const twiceArea = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
		if (twiceArea <= 0) continue;
		const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / twiceArea;
		const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / twiceArea;
		const w = 1 - u - v;
		const margin = Math.min(u, v, w);
		if (margin > bestMargin) {
			bestMargin = margin;
			bestElevation = u * az + v * bz + w * cz;
			if (margin >= 0) return bestElevation;
		}
	}
	return bestElevation;
}
