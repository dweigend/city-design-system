import {
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSegmentMidpointInsideSimpleRing,
	readOrientation2D,
	readVertexMean,
	type Vec2
} from '../../core/geometry';
import { readConcaveTriangles, type PlanTriangle } from './spatial-plan';

function onBoundary(point: Vec2, ring: readonly Vec2[]) {
	return ring.some((a, i) => isSegmentIntersection(point, point, a, ring[(i + 1) % ring.length]));
}

/** Tests a member over a concave plan, allowing boundary runs and contact at a reflex corner. */
export function isMemberInsidePlan(a: Vec2, b: Vec2, ring: readonly Vec2[]) {
	const contains = (point: Vec2) => isPointInsideSimpleRing(point, ring) || onBoundary(point, ring);
	if (!contains(a) || !contains(b)) return false;
	if (a[0] === b[0] && a[1] === b[1]) return true;
	const cuts = [a, b];
	for (const [i, p] of ring.entries()) {
		const q = ring[(i + 1) % ring.length];
		if (
			readOrientation2D(a, b, p) * readOrientation2D(a, b, q) < 0 &&
			readOrientation2D(p, q, a) * readOrientation2D(p, q, b) < 0
		)
			return false;
		if (isSegmentIntersection(p, p, a, b)) cuts.push(p);
	}
	const axis = a[0] !== b[0] ? 0 : 1;
	cuts.sort((p, q) => p[axis] - q[axis]);
	return cuts.every((p, i) => {
		const q = cuts[i + 1];
		if (!q || p[axis] === q[axis] || isSegmentMidpointInsideSimpleRing(p, q, ring)) return true;
		return ring.some((start, j) => {
			const end = ring[(j + 1) % ring.length];
			return isSegmentIntersection(p, p, start, end) && isSegmentIntersection(q, q, start, end);
		});
	});
}

function visibleFrom(hub: Vec2, corner: number, ring: readonly Vec2[]) {
	const end = ring[corner];
	return (
		isSegmentMidpointInsideSimpleRing(hub, end, ring) &&
		ring.every((a, i) => {
			const j = (i + 1) % ring.length;
			return i === corner || j === corner || !isSegmentIntersection(hub, end, a, ring[j]);
		})
	);
}

/** One horizontal hub address and its brace endpoints, shared by every level of a column. */
export function readFrameHub(
	ring: readonly Vec2[],
	triangles: readonly PlanTriangle[] | undefined = readConcaveTriangles(ring)
) {
	const all = ring.map((_, i) => i);
	for (const anchors of [all, ...(triangles ?? [])]) {
		const point = readVertexMean(
			anchors.map((i) => ring[i]),
			'before-sum'
		);
		if (!isPointInsideSimpleRing(point, ring) || onBoundary(point, ring)) continue;
		return {
			point,
			anchors,
			braces: triangles ? all.filter((i) => visibleFrom(point, i, ring)) : all
		};
	}
}
