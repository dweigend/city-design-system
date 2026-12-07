import earcut from 'earcut';
import {
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	measurePolygon,
	type Vec2
} from '../../core/geometry';

export function readFootprintTriangles(ring: readonly Vec2[]) {
	const indices = earcut(ring.flatMap((p) => [...p]));
	const triangles: Vec2[][] = [];
	// Exact arithmetic: a triangle has three corner indices.
	for (let i = 0; i < indices.length; i += 3)
		triangles.push([ring[indices[i]], ring[indices[i + 1]], ring[indices[i + 2]]]);
	return triangles;
}

function readEdgeClearance(point: Vec2, ring: readonly Vec2[]) {
	return Math.min(
		...ring.map((a, i) => measurePointSegmentDistance(point, a, ring[(i + 1) % ring.length]))
	);
}

export function readPileProfile(ring: readonly Vec2[], centroid: Vec2, widthM: number) {
	let center = centroid;
	let clearance = isPointInsideSimpleRing(center, ring) ? readEdgeClearance(center, ring) : 0;
	const diagonalRatio = /* Exact arithmetic: diagonal of a unit square. */ Math.SQRT2;
	if (clearance * diagonalRatio >= widthM) return { center, width: widthM };
	for (const triangle of readFootprintTriangles(ring)) {
		const { centroid } = measurePolygon(triangle);
		if (!centroid) continue;
		const candidate = readEdgeClearance(centroid, ring);
		if (candidate <= clearance) continue;
		center = centroid;
		clearance = candidate;
	}
	return { center, width: Math.min(widthM, clearance * diagonalRatio) };
}
