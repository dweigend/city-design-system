import { cityParcelSpaceConfig } from '../../../config/city-site';
import { distance, measurePointSegmentDistance, type Vec2 } from '../../core/geometry';
import type { CellSpace } from '../../domain/cell-space';

import type { PlanPolygon } from '../../domain/parcels';

const { contactToleranceM, groundSampleSpacingM } = cityParcelSpaceConfig;

/** Samples the world-meter contour and a triangular mesh covering the convex cells. Returns
 * the lowest and highest sampled terrain levels in meters. */
// Exact arithmetic: barycentric coordinates across each triangle.
export function parcelGroundRange(
	space: CellSpace,
	outline: readonly Vec2[],
	groundAt: (point: Vec2) => number
): Readonly<{ low: number; high: number }> {
	let low = Infinity;
	let high = -Infinity;
	const sample = (point: Vec2) => {
		const z = groundAt(point);
		if (!Number.isFinite(z)) throw new RangeError('Sampled parcel ground elevation must be finite');
		low = Math.min(low, z);
		high = Math.max(high, z);
	};
	outline.forEach(sample);
	for (const { quad } of space.cells) {
		const a = quad[0];
		for (let k = 1; k < quad.length - 1; k += 1) {
			const [b, c] = [quad[k], quad[k + 1]];
			const longest = Math.max(distance(a, b), distance(b, c), distance(c, a));
			const n = Math.max(1, Math.ceil(longest / groundSampleSpacingM));
			sampleTriangle(a, b, c, n, sample);
		}
	}
	return { low, high };
}

function sampleTriangle(a: Vec2, b: Vec2, c: Vec2, n: number, sample: (point: Vec2) => void) {
	const [ax, ay] = a;
	const bx = b[0] - ax;
	const by = b[1] - ay;
	const cx = c[0] - ax;
	const cy = c[1] - ay;
	for (let u = 0; u <= n; u++) {
		const ux = u * bx;
		const uy = u * by;
		for (let v = 0; v <= n - u; v++) sample([ax + (ux + v * cx) / n, ay + (uy + v * cy) / n]);
	}
}

type Segment = readonly [Vec2, Vec2];

function rings(polygons: readonly PlanPolygon[]): Segment[] {
	return polygons.flatMap((polygon) =>
		polygon.flatMap((ring) => ring.map((point, i): Segment => [point, ring[(i + 1) % ring.length]]))
	);
}

/** Indices of ring edges whose midpoint lies within the contact tolerance of a boundary. */
export function readParcelContactEdges(
	ring: readonly Vec2[],
	polygons: readonly PlanPolygon[]
): number[] {
	const boundary = rings(polygons);
	return ring.flatMap(([x, y], i) => {
		const [u, v] = ring[(i + 1) % ring.length];
		const mid: Vec2 = [(x + u) / 2, (y + v) / 2];
		return boundary.some(
			(segment) => measurePointSegmentDistance(mid, ...segment) <= contactToleranceM
		)
			? [i]
			: [];
	});
}

/** Whether a point falls within the lateral and endpoint tolerances of a parcel edge. */
export function readParcelEdgeContact([x, y]: Vec2, [ax, ay]: Vec2, [bx, by]: Vec2): boolean {
	if (
		!Number.isFinite(x) ||
		!Number.isFinite(y) ||
		!Number.isFinite(ax) ||
		!Number.isFinite(ay) ||
		!Number.isFinite(bx) ||
		!Number.isFinite(by)
	) {
		throw new RangeError('Parcel edge contact coordinates must be finite');
	}
	const [dx, dy] = [bx - ax, by - ay];
	const length = Math.hypot(dx, dy);
	if (!Number.isFinite(length) || length === 0) {
		throw new RangeError('Parcel edge must have positive finite length');
	}
	const across = ((x - ax) * dy - (y - ay) * dx) / length;
	const along = ((x - ax) * dx + (y - ay) * dy) / length;
	return (
		Math.abs(across) <= contactToleranceM &&
		along >= -contactToleranceM &&
		along <= length + contactToleranceM
	);
}
