import { defaults } from '../../../config/geometry';
import { isFiniteVector, type Vec2, type Vec3 } from './vectors';

export function measurePolygon(points: readonly (Vec2 | Vec3)[]) {
	if (!points.length)
		return { area: /* Exact arithmetic: an empty ring has zero area. */ 0, centroid: undefined };
	const origin = points[0];
	const ox = origin[0];
	const oy = origin[1];
	let twiceArea = 0;
	let xMoment = 0;
	let yMoment = 0;
	for (let i = 0; i < points.length; i++) {
		const point = points[i];
		const next = points[i + 1 === points.length ? 0 : i + 1];
		const ax = point[0] - ox;
		const ay = point[1] - oy;
		const bx = next[0] - ox;
		const by = next[1] - oy;
		const cross = ax * by - bx * ay;
		twiceArea += cross;
		xMoment += (ax + bx) * cross;
		yMoment += (ay + by) * cross;
	}
	const centroid: Vec2 = twiceArea
		? [
				ox + xMoment / /* Exact arithmetic: polygon centroid denominator. */ (3 * twiceArea),
				oy + yMoment / /* Exact arithmetic: polygon centroid denominator. */ (3 * twiceArea)
			]
		: [ox, oy];
	return { area: twiceArea / 2, centroid };
}

// Exact arithmetic: at least three corners form a polygon.
export function isConvexCounterclockwise(points: readonly Vec2[]): boolean {
	if (points.length < 3) return false;
	let positive = false;
	for (const [i, [ax, ay]] of points.entries()) {
		const [bx, by] = points[(i + 1) % points.length];
		const [cx, cy] = points[(i + 2) % points.length];
		const turn = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
		if (turn < -defaults.convexTurnToleranceM2) return false;
		if (turn > 0) positive = true;
	}
	return positive;
}

export function convexHull(points: readonly Vec2[]): readonly Vec2[] {
	const sorted = points.toSorted(([ax, ay], [bx, by]) => ax - bx || ay - by);
	if (sorted.length < 2) return sorted;
	const half = (ordered: readonly Vec2[]) => {
		const ring: Vec2[] = [];
		for (const point of ordered) {
			while (ring.length >= 2) {
				const [ax, ay] = ring[ring.length - 2];
				const [bx, by] = ring[ring.length - 1];
				if ((bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax) > 0) break;
				ring.pop();
			}
			ring.push(point);
		}
		ring.pop();
		return ring;
	};
	const first = sorted[0];
	const last = sorted[sorted.length - 1];
	if (first[0] === last[0] && first[1] === last[1]) return [first];
	return [...half(sorted), ...half(sorted.reverse())];
}

const binary64View = new DataView(
	new ArrayBuffer(/* Exact arithmetic: 8-byte float64 buffer. */ 8)
);
const binary64Offset = /* Exact arithmetic: byte offset zero in the 8-byte buffer. */ 0;
const subnormalExponent = /* Exact arithmetic: binary64 subnormal exponent (-1022 - 52). */ -1074;
const normalExponentBias = /* Exact arithmetic: binary64 exponent bias (1023) plus 52 significand bits. */ 1075;
const orientFilterFactor =
	/* Exact arithmetic: conservative Shewchuk orient2d filter (4 * eps). */ 4 * Number.EPSILON;

const minimumFilteredScale =
	/* Exact arithmetic: keeps the error bound above the binary64 underflow range. */ 2 ** -970;

const zeroDyadic: readonly [mantissa: bigint, exponent: number] = [
	/* Exact arithmetic: zero mantissa. */ 0n,
	/* Exact arithmetic: zero exponent. */ 0
];

function readDyadic(value: number): readonly [mantissa: bigint, exponent: number] {
	if (value === 0) return zeroDyadic;
	binary64View.setFloat64(binary64Offset, value);
	const bits = binary64View.getBigUint64(binary64Offset);
	const negative = bits >> 63n !== 0n;
	const rawExponent = Number((bits >> 52n) & 0x7ffn);
	const fraction = bits & 0xfffffffffffffn;
	const mantissa = rawExponent === 0 ? fraction : (1n << 52n) | fraction;
	const exponent = rawExponent === 0 ? subnormalExponent : rawExponent - normalExponentBias;
	return [negative ? -mantissa : mantissa, exponent];
}

export function readDyadicIntegers(values: readonly number[]): {
	integers: readonly bigint[];
	exponent: number;
} {
	const parts = values.map(readDyadic);
	let minExponent = Infinity;
	for (const [mantissa, exponent] of parts)
		if (mantissa !== 0n && exponent < minExponent) minExponent = exponent;
	return {
		exponent: Number.isFinite(minExponent) ? minExponent : 0,
		integers: parts.map(([mantissa, exponent]) =>
			mantissa === 0n ? 0n : mantissa << BigInt(exponent - minExponent)
		)
	};
}

function exactTurn(a: Vec2, b: Vec2, c: Vec2): number {
	const {
		integers: [ax, ay, bx, by, cx, cy]
	} = readDyadicIntegers([a[0], a[1], b[0], b[1], c[0], c[1]]);
	const determinant = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
	return determinant > 0n ? 1 : determinant < 0n ? -1 : 0;
}

export function readOrientation2D(a: Vec2, b: Vec2, c: Vec2): number {
	const bx = b[0] - a[0];
	const by = b[1] - a[1];
	const cx = c[0] - a[0];
	const cy = c[1] - a[1];
	if ((bx === 0 || cy === 0) && (by === 0 || cx === 0)) return 0;
	const left = bx * cy;
	const right = by * cx;
	const determinant = left - right;
	const scale = Math.abs(left) + Math.abs(right);
	if (scale >= minimumFilteredScale && Math.abs(determinant) > scale * orientFilterFactor)
		return Math.sign(determinant);
	return exactTurn(a, b, c);
}

export function isSimpleRingCounterclockwise(ring: readonly Vec2[]): boolean {
	let corner = 0;
	for (let i = 1; i < ring.length; i++) {
		const [x, y] = ring[i];
		const [leftX, leftY] = ring[corner];
		if (x < leftX || (x === leftX && y < leftY)) corner = i;
	}
	// The lowest leftmost corner of a simple ring is strictly convex.
	return (
		readOrientation2D(
			ring[(corner + ring.length - 1) % ring.length],
			ring[corner],
			ring[(corner + 1) % ring.length]
		) > 0
	);
}

function inSegmentBounds(point: Vec2, a: Vec2, b: Vec2): boolean {
	return (
		point[0] >= Math.min(a[0], b[0]) &&
		point[0] <= Math.max(a[0], b[0]) &&
		point[1] >= Math.min(a[1], b[1]) &&
		point[1] <= Math.max(a[1], b[1])
	);
}

export function isSegmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
	if (
		Math.max(a[0], b[0]) < Math.min(c[0], d[0]) ||
		Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
		Math.max(a[1], b[1]) < Math.min(c[1], d[1]) ||
		Math.max(c[1], d[1]) < Math.min(a[1], b[1])
	)
		return false;
	const abC = readOrientation2D(a, b, c);
	const abD = readOrientation2D(a, b, d);
	const cdA = readOrientation2D(c, d, a);
	const cdB = readOrientation2D(c, d, b);
	if (abC === 0 && inSegmentBounds(c, a, b)) return true;
	if (abD === 0 && inSegmentBounds(d, a, b)) return true;
	if (cdA === 0 && inSegmentBounds(a, c, d)) return true;
	if (cdB === 0 && inSegmentBounds(b, c, d)) return true;
	return Math.sign(abC) * Math.sign(abD) < 0 && Math.sign(cdA) * Math.sign(cdB) < 0;
}

function retraces(previous: Vec2, a: Vec2, b: Vec2): boolean {
	return (
		(inSegmentBounds(previous, a, b) || inSegmentBounds(b, previous, a)) &&
		readOrientation2D(previous, a, b) === 0
	);
}

function ringsMeet(first: readonly Vec2[], second: readonly Vec2[]): boolean {
	for (let i = 0; i < first.length; i++) {
		const a = first[i];
		const b = first[(i + 1) % first.length];
		for (let j = 0; j < second.length; j++) {
			if (isSegmentIntersection(a, b, second[j], second[(j + 1) % second.length])) return true;
		}
	}
	return false;
}

export function isPointInsideSimpleRing(point: Vec2, ring: readonly Vec2[]): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const a = ring[i];
		const b = ring[j];
		if (a[1] > point[1] === b[1] > point[1]) continue;
		const side = readOrientation2D(a, b, point);
		if (b[1] > a[1] ? side > 0 : side < 0) inside = !inside;
	}
	return inside;
}

export function isSegmentMidpointInsideSimpleRing(
	a: Vec2,
	b: Vec2,
	ring: readonly Vec2[]
): boolean {
	const { integers } = readDyadicIntegers([...a, ...b, ...ring.flat()]);
	const [startX, startY, endX, endY, ...corners] = integers;
	const x = startX + endX;
	const y = startY + endY;
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		// Compare in half-units so that the midpoint and ring corners are all integers.
		const ax = corners[2 * i] * 2n;
		const ay = corners[2 * i + 1] * 2n;
		const by = corners[2 * j + 1] * 2n;
		if (ay > y === by > y) continue;
		const bx = corners[2 * j] * 2n;
		const side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
		if (by > ay ? side > 0n : side < 0n) inside = !inside;
	}
	return inside;
}

export function isSimpleRing(ring: readonly Vec2[]): boolean {
	const count = ring.length;
	if (ring.length < 3 || !Array.from(ring).every((point) => isFiniteVector(point, 2))) return false;
	// A triangle is simple exactly when its vertices are noncollinear.
	if (count === /* Exact arithmetic: a triangle has three vertices. */ 3)
		return readOrientation2D(ring[0], ring[1], ring[2]) !== 0;
	for (let i = 0; i < count; i++) {
		const a = ring[i];
		const b = ring[(i + 1) % count];
		if (retraces(ring[(i + count - 1) % count], a, b)) return false;
		const last = i === 0 ? count - 1 : count;
		for (let j = i + /* Exact arithmetic: skip the adjacent edge. */ 2; j < last; j++) {
			if (isSegmentIntersection(a, b, ring[j], ring[(j + 1) % count])) return false;
		}
	}
	return true;
}

function ringsOverlap(first: readonly Vec2[], second: readonly Vec2[]) {
	return (
		ringsMeet(first, second) ||
		isPointInsideSimpleRing(second[0], first) ||
		isPointInsideSimpleRing(first[0], second)
	);
}

export function isSimplePolygon(
	outline: readonly Vec2[],
	holes: readonly (readonly Vec2[])[] = []
): boolean {
	if (!isSimpleRing(outline)) return false;
	let netArea = Math.abs(measurePolygon(outline).area);
	if (netArea <= 0) return false;
	for (let i = 0; i < holes.length; i++) {
		const hole = holes[i];
		if (!isSimpleRing(hole)) return false;
		if (ringsMeet(outline, hole) || !isPointInsideSimpleRing(hole[0], outline)) return false;
		for (let j = 0; j < i; j++) if (ringsOverlap(holes[j], hole)) return false;
		netArea -= Math.abs(measurePolygon(hole).area);
	}
	return netArea > 0;
}
