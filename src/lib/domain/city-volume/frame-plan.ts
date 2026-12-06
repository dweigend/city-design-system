import {
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSegmentMidpointInsideSimpleRing,
	readVertexMean,
	type Vec2
} from '../../core/geometry';
import { readConcaveTriangles } from './spatial-plan';

function onBoundary(point: Vec2, ring: readonly Vec2[]) {
	return ring.some((a, i) => isSegmentIntersection(point, point, a, ring[(i + 1) % ring.length]));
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
export function readFrameHub(ring: readonly Vec2[]) {
	const all = ring.map((_, i) => i);
	const triangles = readConcaveTriangles(ring);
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
