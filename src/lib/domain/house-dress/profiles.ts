import { readVertexMean, type Vec2 } from '../../core/geometry';
import { defaults } from '../../../config/house-dress';
import { readWallFrame as side } from './wall';

import type { DressFillKind } from './styles';

const { curveSegments, chamferShareRatio, insetLimitRatio } = defaults;

/** Shortest distance in meters from the vertex average of a convex polygon to its sides. */
export function inradius(points: readonly Vec2[]): number {
	const [cx, cy] = readVertexMean(points);
	return Math.min(
		...points.map((_, i) => {
			const { a, normal } = side(points, i);
			return (a[0] - cx) * normal[0] + (a[1] - cy) * normal[1];
		})
	);
}

function clip(polygon: readonly Vec2[], a: Vec2, normal: Vec2, distance: number): Vec2[] {
	const depth = ([x, y]: Vec2) => (x - a[0]) * normal[0] + (y - a[1]) * normal[1] + distance;
	const result: Vec2[] = [];
	polygon.forEach((p, i) => {
		const q = polygon[(i + 1) % polygon.length];
		const [dp, dq] = [depth(p), depth(q)];
		if (dp <= 0) result.push(p);
		if (dp * dq < 0) {
			const t = dp / (dp - dq);
			result.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	});
	return result;
}

/** The convex counterclockwise polygon with every side moved inward by `distance` meters, as the
 * intersection of the moved half-planes; sides that vanish drop out. Empty when nothing remains. */
export function inset(points: readonly Vec2[], distance: number): Vec2[] {
	return insetSides(
		points,
		points.map(() => distance)
	);
}

/** The convex counterclockwise polygon with side i moved inward by `distances[i]` meters; empty
 * when nothing remains. */
export function insetSides(points: readonly Vec2[], distances: readonly number[]): Vec2[] {
	if (points.length < /* Exact arithmetic: minimum corners of a polygon. */ 3) {
		throw new RangeError('Outline must have at least three vertices');
	}
	if (distances.length !== points.length) {
		throw new RangeError(
			`Expected one inset distance per side (${points.length} sides, ${distances.length} distances)`
		);
	}
	for (const distance of distances) {
		if (!Number.isFinite(distance)) throw new RangeError('Inset distance must be finite');
	}
	let polygon: Vec2[] = [...points];
	points.forEach((_, i) => {
		const { a, normal } = side(points, i);
		polygon = clip(polygon, a, normal, distances[i]);
	});
	return polygon.length < 3 || doubleArea(polygon) <= 0 ? [] : polygon;
}

// Exact arithmetic: twice the signed area from the first point.
function doubleArea(points: readonly Vec2[]): number {
	let sum = 0;
	for (let i = 1; i + 1 < points.length; i += 1) {
		const [ox, oy] = points[0];
		sum +=
			(points[i][0] - ox) * (points[i + 1][1] - oy) - (points[i + 1][0] - ox) * (points[i][1] - oy);
	}
	return sum;
}

/** A convex polygon inset by `gap` with corners rounded to `radius`: the polygon inset by
 * gap + radius and grown back by radius along arcs, so it stays inside the original. The radius
 * halves until the inner polygon keeps an area. */
export function rounded(points: readonly Vec2[], gap: number, radius: number): Vec2[] {
	if (!Number.isFinite(gap) || !Number.isFinite(radius) || radius < 0) {
		throw new RangeError('Rounding gap must be finite and radius must be non-negative and finite');
	}
	if (radius === 0) return inset(points, gap);
	let r = radius;
	let core = inset(points, gap + r);
	while (!core.length && r > Number.EPSILON) {
		r /= /* Exact arithmetic: bisect the rounding radius. */ 2;
		core = inset(points, gap + r);
	}
	if (!core.length) return inset(points, gap);
	const n = core.length;
	const steps = Math.max(1, Math.round(curveSegments / n));
	return core
		.flatMap(([x, y], i) => {
			const from = side(core, (i + n - 1) % n).normal;
			const to = side(core, i).normal;
			const a0 = Math.atan2(from[1], from[0]);
			let sweep = Math.atan2(to[1], to[0]) - a0;
			if (sweep < 0) sweep += 2 * Math.PI;
			return Array.from({ length: steps + 1 }, (_, k): Vec2 => {
				const angle = a0 + (sweep * k) / steps;
				return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
			});
		})
		.filter(
			(point, k, all) =>
				k === 0 ||
				Math.hypot(point[0] - all[k - 1][0], point[1] - all[k - 1][1]) >
					Number.EPSILON * (1 + Math.abs(point[0]))
		);
}

/** A convex polygon inset by `gap` with each corner cut back by `cut` meters along its sides. */
export function chamfered(points: readonly Vec2[], gap: number, cut: number): Vec2[] {
	const core = inset(points, gap);
	const n = core.length;
	return core.flatMap((point, i) => {
		const toward = (other: Vec2): Vec2 => {
			const [dx, dy] = [other[0] - point[0], other[1] - point[1]];
			const share = Math.min(defaults.chamferMaximumEdgeShareRatio, cut / Math.hypot(dx, dy));
			return [point[0] + dx * share, point[1] + dy * share];
		};
		return [toward(core[(i + n - 1) % n]), toward(core[(i + 1) % n])];
	});
}

export function measureInsetDistance(outline: readonly Vec2[], gapM: number): number {
	return Math.min(gapM, inradius(outline) * insetLimitRatio);
}

export function measureInsetShare(outline: readonly Vec2[], gapM: number): number {
	return Math.min(gapM / inradius(outline), insetLimitRatio);
}

export function createShapedOutline(
	kind: DressFillKind | 'inset',
	outline: readonly Vec2[],
	gapM: number,
	roundShareRatio: number
): Vec2[] {
	const gap = measureInsetDistance(outline, gapM);
	let shape: Vec2[];
	switch (kind) {
		case 'round':
		case 'capsule':
			shape = rounded(outline, gap, roundShareRatio * Math.max(0, inradius(outline) - gap));
			break;
		case 'chamfer':
			shape = chamfered(outline, gap, chamferShareRatio * inradius(outline));
			break;
		default:
			// Pods follow the same inset as blocks. Their callers still omit flat-wall cladding.
			shape = inset(outline, gap);
	}
	return shape.length < 3 ? [...outline] : shape;
}
