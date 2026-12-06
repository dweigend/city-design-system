import {
	crossProduct,
	displacement,
	distance,
	dotProduct,
	interpolation,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSimpleRing,
	measurePolygon,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';

export type SegmentAxis = Readonly<{ start: Vec3; end: Vec3; radiusM: number; probe?: true }>;
export type SubsurfaceObstacle = Readonly<{
	id: string;
	bounds: Bounds3;
	footprint?: readonly Vec2[];
	axis?: SegmentAxis;
	clearanceM?: number;
	cutRings?: readonly [readonly Vec3[], readonly Vec3[]];
}>;

export function readObstacleMargin(
	obstacle: SubsurfaceObstacle,
	margin: number,
	clearanceM: number
) {
	return Math.max(margin, margin - clearanceM + (obstacle.clearanceM ?? 0));
}

export function readFootprint({ min, max }: Bounds3, footprint?: readonly Vec2[]) {
	const ring =
		footprint ??
		([
			[min[0], min[1]],
			[max[0], min[1]],
			[max[0], max[1]],
			[min[0], max[1]]
		] as const);
	if (
		!isSimpleRing(ring) ||
		!ring.every(([x, y]) => x >= min[0] && x <= max[0] && y >= min[1] && y <= max[1])
	)
		throw new RangeError('Expected a simple footprint inside its bounds');
	const { area, centroid } = measurePolygon(ring);
	if (area === 0 || !centroid) throw new RangeError('Expected a footprint with positive area');
	return { ring: area > 0 ? ring : ring.toReversed(), area: Math.abs(area), centroid };
}

export function readAxisBounds({ start, end, radiusM }: SegmentAxis): Bounds3 {
	return {
		min: [
			Math.min(start[0], end[0]) - radiusM,
			Math.min(start[1], end[1]) - radiusM,
			Math.min(start[2], end[2]) - radiusM
		],
		max: [
			Math.max(start[0], end[0]) + radiusM,
			Math.max(start[1], end[1]) + radiusM,
			Math.max(start[2], end[2]) + radiusM
		]
	};
}

const clamp = (t: number) => Math.min(1, Math.max(0, t));

function pointDistance(p: Vec3, a: Vec3, b: Vec3) {
	const axis = displacement(a, b);
	const lengthSquared = dotProduct(axis, axis);
	const t = lengthSquared === 0 ? 0 : clamp(dotProduct(displacement(a, p), axis) / lengthSquared);
	return distance(p, interpolation(a, b, t));
}

export function readSegmentDistance(a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
	const u = displacement(a, b);
	const v = displacement(c, d);
	const delta = displacement(a, c);
	const normal = crossProduct(u, v);
	const determinant = dotProduct(normal, normal);
	if (determinant > 0) {
		const s = dotProduct(crossProduct(delta, v), normal) / determinant;
		const t = dotProduct(crossProduct(delta, u), normal) / determinant;
		if (s === clamp(s) && t === clamp(t))
			return distance(interpolation(a, b, s), interpolation(c, d, t));
	}
	return Math.min(
		pointDistance(a, c, d),
		pointDistance(b, c, d),
		pointDistance(c, a, b),
		pointDistance(d, a, b)
	);
}

function readHeightInterval(a: Vec3, b: Vec3, low: number, high: number) {
	const dz = b[2] - a[2];
	if (dz === 0)
		return a[2] >= low && a[2] <= high
			? /* Exact arithmetic: a level segment retains its whole unit interval. */ [0, 1]
			: undefined;
	const first = (low - a[2]) / dz;
	const last = (high - a[2]) / dz;
	const entry = Math.max(0, Math.min(first, last));
	const exit = Math.min(1, Math.max(first, last));
	if (entry <= exit) return [entry, exit];
}

function readEdgeDistance(a: Vec3, b: Vec3, p: Vec2, q: Vec2, low: number, high: number) {
	const bottomA: Vec3 = [...p, low];
	const bottomB: Vec3 = [...q, low];
	const topA: Vec3 = [...p, high];
	const topB: Vec3 = [...q, high];
	return Math.min(
		readSegmentDistance(a, b, bottomA, bottomB),
		readSegmentDistance(a, b, topA, topB),
		readSegmentDistance(a, b, bottomA, topA),
		readSegmentDistance(a, b, bottomB, topB)
	);
}

const plan = ([x, y]: Vec3): Vec2 => [x, y];
const onPlane = ([x, y]: Vec2): Vec3 => [
	x,
	y,
	/* Exact arithmetic: project onto the XY plane. */ 0
];

function hitsPlan(a: Vec2, b: Vec2, ring: readonly Vec2[]) {
	return (
		isPointInsideSimpleRing(a, ring) ||
		isPointInsideSimpleRing(b, ring) ||
		ring.some((p, index) => isSegmentIntersection(a, b, p, ring[(index + 1) % ring.length]))
	);
}

export function hitsPrism(
	a: Vec3,
	b: Vec3,
	bounds: Bounds3,
	ring: readonly Vec2[],
	margin: number
) {
	const low = bounds.min[2];
	const high = bounds.max[2];
	const interval = readHeightInterval(a, b, low, high);
	if (interval) {
		const [start, end] = interval.map((t) => plan(interpolation(a, b, t)));
		if (hitsPlan(start, end, ring)) return true;
		// At an interior closest approach to a vertical face, projection stays at the same Z.
		if (
			ring.some(
				(p, index) =>
					readSegmentDistance(
						onPlane(start),
						onPlane(end),
						onPlane(p),
						onPlane(ring[(index + 1) % ring.length])
					) <= margin
			)
		)
			return true;
	}
	return (
		[low, high].some((z) => {
			const interval = readHeightInterval(a, b, z - margin, z + margin);
			return interval && hitsPlan(...readPlanSegment(a, b, interval), ring);
		}) ||
		ring.some((p, i) => readEdgeDistance(a, b, p, ring[(i + 1) % ring.length], low, high) <= margin)
	);
}

function readPlanSegment(a: Vec3, b: Vec3, [s, t]: readonly number[]): [Vec2, Vec2] {
	return [plan(interpolation(a, b, s)), plan(interpolation(a, b, t))];
}
