import {
	isSegmentMidpointInsideSimpleRing,
	isSegmentIntersection,
	isSimpleRing,
	isSimpleRingCounterclockwise,
	type Vec2
} from '../../core/geometry';
import { required } from '../../core/invariant';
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
		return isSegmentMidpointInsideSimpleRing(a.xy, b.xy, other.ring);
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

function validateRing(ring: readonly Vec2[]) {
	if (!Array.isArray(ring) || !isSimpleRing(ring))
		throw new RangeError('Expected a simple polygon with finite, distinct corners');
	if (!isSimpleRingCounterclockwise(ring))
		throw new RangeError('Expected a nondegenerate counterclockwise polygon');
}

function weldCorners(polygons: readonly TerrainGridPolygon[]) {
	const vertices = new Map<string, string>();
	// The smallest incident polygon ID owns each vertex, independent of input order.
	const ordered = polygons.toSorted((a, b) => {
		if (a.id === b.id) return 0;
		return a.id < b.id ? -1 : 1;
	});
	for (const { id, ring } of ordered) {
		for (const [index, [x, y]] of ring.entries()) {
			const key = encodeKey([x, y]);
			if (!vertices.has(key)) vertices.set(key, encodeKey([id, index]));
		}
	}
	return vertices;
}

function readPolygon({ id, ring }: TerrainGridPolygon, vertices: ReadonlyMap<string, string>) {
	const corners = ring.map(([x, y]): Node => ({
		id: required(vertices.get(encodeKey([x, y])), 'welded corner'),
		xy: [x, y]
	}));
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
	const validated = Array.from(polygons, (polygon: TerrainGridPolygon) => {
		if (!polygon || typeof polygon.id !== 'string' || !polygon.id || ids.has(polygon.id))
			throw new RangeError('Expected unique nonempty polygon IDs');
		ids.add(polygon.id);
		validateRing(polygon.ring);
		return polygon;
	});
	const vertices = weldCorners(validated);
	const layout = validated.map((polygon) => readPolygon(polygon, vertices));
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
