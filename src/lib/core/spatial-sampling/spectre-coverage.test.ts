import { expect, test } from 'bun:test';
import {
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSimpleRing,
	type Vec2
} from '../geometry';
import { createSpectreTiling, type SpectreBounds } from './index';
import { compare, outline } from './spectre-test-outline';

type Segment = readonly [Vec2, Vec2];
const window = { min: [21, -32], max: [42, -16] } as const;

function segments(ring: readonly Vec2[]): Segment[] {
	return ring.map((point, i) => [point, ring[(i + 1) % ring.length]]);
}

function contains({ min, max }: SpectreBounds, [x, y]: Vec2): boolean {
	return x >= min[0] && x <= max[0] && y >= min[1] && y <= max[1];
}

function meets(ring: readonly Vec2[], bounds: SpectreBounds): boolean {
	const [x, y] = bounds.min;
	const [u, v] = bounds.max;
	const corners: Vec2[] = [bounds.min, [u, y], bounds.max, [x, v]];
	return (
		ring.some((point) => contains(bounds, point)) ||
		corners.some((point) => isPointInsideSimpleRing(point, ring)) ||
		segments(corners).some(([a, b]) =>
			segments(ring).some(([c, d]) => isSegmentIntersection(a, b, c, d))
		)
	);
}

test('every emitted Spectre meets the window through its curved outline or interior', () => {
	for (const tile of createSpectreTiling(window, 1.25)) {
		expect(meets(outline(tile.edges, 64), window)).toBe(true);
	}
	const point = { min: [0, 0], max: [0, 0] } as const;
	expect(createSpectreTiling(point, 1)).toHaveLength(1);
});

function ringBounds(ring: readonly Vec2[]): SpectreBounds {
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	return { min: [Math.min(...xs), Math.min(...ys)], max: [Math.max(...xs), Math.max(...ys)] };
}

function boxesMeet(a: SpectreBounds, b: SpectreBounds): boolean {
	return a.min.every((min, i) => min <= b.max[i] && a.max[i] >= b.min[i]);
}

function overlapsEdge([a, b]: Segment, [c, d]: Segment): boolean {
	if (!isSegmentIntersection(a, b, c, d)) return false;
	const shared = [a, b].find((point) => compare(point, c) === 0 || compare(point, d) === 0);
	if (!shared) return true;
	const other = compare(a, shared) === 0 ? b : a;
	const target = compare(c, shared) === 0 ? d : c;
	// With counterclockwise rings, matching directions put both interiors on the same side.
	if (compare(other, target) === 0) return compare(a, c) === 0;
	// Shared endpoints are permitted. Passing through either segment's open interior is not.
	return (
		isSegmentIntersection(shared, other, target, target) ||
		isSegmentIntersection(shared, target, other, other)
	);
}

function strictlyInside(point: Vec2, ring: Vec2[], edges: Segment[]): boolean {
	return (
		isPointInsideSimpleRing(point, ring) &&
		!edges.some(([a, b]) => isSegmentIntersection(a, b, point, point))
	);
}

function hasInteriorEdge(edges: Segment[], ring: Vec2[], boundary: Segment[]): boolean {
	return edges.some(([a, b]) => {
		if (strictlyInside(a, ring, boundary)) return true;
		if (boundary.some(([c, d]) => compare(a, d) === 0 && compare(b, c) === 0)) return false;
		const middle: Vec2 = [a[0] + (b[0] - a[0]) / 2, a[1] + (b[1] - a[1]) / 2];
		// With all edge intersections confined to shared endpoints, one interior point
		// decides whether the open edge enters the other polygon.
		return strictlyInside(middle, ring, boundary);
	});
}

test('subdivided Spectres have no crossing edges or interior containment', () => {
	const polygons = createSpectreTiling(window, 1.25).map(({ edges }) => {
		const ring = outline(edges, 16);
		expect(isSimpleRing(ring)).toBe(true);
		return { ring, edges: segments(ring), bounds: ringBounds(ring) };
	});
	for (const [i, a] of polygons.entries()) {
		for (const b of polygons.slice(i + 1)) {
			if (!boxesMeet(a.bounds, b.bounds)) continue;
			expect(a.edges.some((edge) => b.edges.some((other) => overlapsEdge(edge, other)))).toBe(
				false
			);
			expect(hasInteriorEdge(a.edges, b.ring, b.edges)).toBe(false);
			expect(hasInteriorEdge(b.edges, a.ring, a.edges)).toBe(false);
		}
	}
});
