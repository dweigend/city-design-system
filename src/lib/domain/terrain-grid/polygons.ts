import {
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSimpleRing,
	measurePolygon,
	type Vec2
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { Candidate, Node } from './carrier';

export type TerrainGridPolygon = Readonly<{ id: string; ring: readonly Vec2[] }>;
type Edge = readonly [Node, Node];

function meetsOnlyAtSharedCorner([a, b]: Edge, [c, d]: Edge) {
	const common = a.id === c.id || a.id === d.id ? a : b;
	const first = common.id === a.id ? b : a;
	const second = common.id === c.id ? d : c;
	return (
		[a.id, b.id].some((id) => id === c.id || id === d.id) &&
		!isSegmentIntersection(a.xy, b.xy, second.xy, second.xy) &&
		!isSegmentIntersection(c.xy, d.xy, first.xy, first.xy)
	);
}

function sides(corners: readonly Node[]): Edge[] {
	return corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]]);
}

function readBounds(ring: readonly Vec2[]) {
	let [minX, minY] = ring[0];
	let [maxX, maxY] = ring[0];
	for (const [x, y] of ring) {
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
	}
	return { minX, maxX, minY, maxY };
}

function interiorEdge(edges: readonly Edge[], other: ReturnType<typeof readPolygon>) {
	const keys = new Set(other.edges.map(([a, b]) => encodeKey([b.id, a.id])));
	return edges.some(([a, b]) => {
		if (keys.has(encodeKey([a.id, b.id]))) return false;
		const mid: Vec2 = [a.xy[0] / 2 + b.xy[0] / 2, a.xy[1] / 2 + b.xy[1] / 2];
		return isPointInsideSimpleRing(mid, other.ring);
	});
}

function validateJoin(
	first: ReturnType<typeof readPolygon>,
	second: ReturnType<typeof readPolygon>
) {
	for (const [a, b] of first.edges) {
		for (const [c, d] of second.edges) {
			if (a.id === d.id && b.id === c.id) continue;
			if (!isSegmentIntersection(a.xy, b.xy, c.xy, d.xy)) continue;
			if (!meetsOnlyAtSharedCorner([a, b], [c, d]))
				throw new RangeError('Polygon edges cross, overlap or form a partial seam');
		}
	}
	// Once crossings and partial seams are excluded, every non-shared edge
	// stays either inside or outside the other ring between its endpoints.
	if (interiorEdge(first.edges, second) || interiorEdge(second.edges, first))
		throw new RangeError('Polygon interiors must not overlap');
}

function readPolygon({ id, ring }: TerrainGridPolygon) {
	if (!Array.isArray(ring) || !isSimpleRing(ring))
		throw new RangeError('Expected a simple polygon with finite, distinct corners');
	const { area } = measurePolygon(ring);
	if (!Number.isFinite(area) || area <= 0)
		throw new RangeError('Expected a nondegenerate counterclockwise polygon');
	const corners = ring.map(([x, y]): Node => ({ id: encodeKey([x, y]), xy: [x, y] }));
	return {
		cell: { id, corners } satisfies Candidate,
		ring,
		edges: sides(corners),
		...readBounds(ring)
	};
}

export function readPolygonCandidates(polygons: readonly TerrainGridPolygon[]): Candidate[] {
	if (!Array.isArray(polygons) || !polygons.length)
		throw new RangeError('Expected at least one plan polygon');
	const ids = new Set<string>();
	const layout = Array.from(polygons, (polygon: TerrainGridPolygon) => {
		if (!polygon || typeof polygon.id !== 'string' || !polygon.id || ids.has(polygon.id))
			throw new RangeError('Expected unique nonempty polygon IDs');
		ids.add(polygon.id);
		return readPolygon(polygon);
	});
	const sweep = [...layout].sort((a, b) => a.minX - b.minX);
	for (const [index, first] of sweep.entries()) {
		for (let j = index + 1; j < sweep.length; j++) {
			const second = sweep[j];
			if (second.minX > first.maxX) break;
			if (second.minY <= first.maxY && second.maxY >= first.minY) validateJoin(first, second);
		}
	}
	return layout.map(({ cell }) => cell);
}
