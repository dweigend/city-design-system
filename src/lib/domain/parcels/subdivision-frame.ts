import { areaPaths, difference, FillRule, intersect, union, type Path64 } from 'clipper2-ts';
import type { Vec2 } from '../../core/geometry';

export type Point = readonly [bigint, bigint];
export type Ring = readonly Point[];

export const compareId = (a: string, b: string) => (a < b ? -1 : Number(a > b));
export const key = ([x, y]: Point) => `${x},${y}`;
export const delta = ([x, y]: Point, [u, v]: Point): Point => [x - u, y - v];
export const dot = ([x, y]: Point, [u, v]: Point) => x * u + y * v;
export const cross = ([x, y]: Point, [u, v]: Point) => x * v - y * u;
export const left = ([x, y]: Point): Point => [-y, x];
export const norm2 = (p: Point) => dot(p, p);
export const abs = (n: bigint) => (n < 0n ? -n : n);

export function edges(ring: Ring) {
	return ring.map((a, i) => [a, ring[(i + 1) % ring.length]] as const);
}

export function area2(ring: Ring) {
	return edges(ring).reduce((sum, [a, b]) => sum + cross(a, b), 0n);
}

export function frameFor(gross: readonly Vec2[], quantum: number, extent: number) {
	const origin: Vec2 = [Math.min(...gross.map(([x]) => x)), Math.min(...gross.map(([, y]) => y))];
	function quantize(value: number, offset: number) {
		const local = (value - offset) / quantum;
		const integer = Math.sign(local) * Math.round(Math.abs(local));
		if (!Number.isSafeInteger(integer) || Math.abs(value - offset) > extent)
			throw new RangeError('Point exceeds the block lattice');
		return BigInt(integer);
	}
	return {
		origin,
		snap: ([x, y]: Vec2): Point => [quantize(x, origin[0]), quantize(y, origin[1])],
		read: ([x, y]: Point): Vec2 => [
			origin[0] + Number(x) * quantum,
			origin[1] + Number(y) * quantum
		],
		area: (ring: Ring) => (Number(area2(ring)) * quantum ** 2) / 2,
		length: (p: Point) => Math.sqrt(Number(norm2(p))) * quantum
	};
}

export function roundedRatio(numerator: bigint, denominator: bigint) {
	if (denominator < 0n) return roundedRatio(-numerator, -denominator);
	const rounded = (2n * abs(numerator) + denominator) / (2n * denominator);
	return numerator < 0n ? -rounded : rounded;
}

export function canonical(ring: Ring): Ring {
	const start = ring.reduce((best, [x, y], i) => {
		const [u, v] = ring[best];
		return x < u || (x === u && y < v) ? i : best;
	}, 0);
	return [...ring.slice(start), ...ring.slice(0, start)];
}

export function split(
	ring: Ring,
	axis: Point,
	station: bigint,
	divisor = 1n
): readonly [Ring, Ring] {
	const lower: Point[] = [];
	const upper: Point[] = [];
	for (const [a, b] of edges(ring)) {
		const before = divisor * dot(a, axis) - station;
		const after = divisor * dot(b, axis) - station;
		if (before <= 0n) lower.push(a);
		if (before >= 0n) upper.push(a);
		if ((before < 0n && after > 0n) || (before > 0n && after < 0n)) {
			const hit: Point = [
				roundedRatio(before * b[0] - after * a[0], before - after),
				roundedRatio(before * b[1] - after * a[1], before - after)
			];
			if (key(lower.at(-1) ?? a) !== key(hit) || before > 0n) lower.push(hit);
			if (key(upper.at(-1) ?? a) !== key(hit) || before < 0n) upper.push(hit);
		}
	}
	function clean(points: Point[]) {
		return canonical(
			points.filter(
				(point, i) => key(point) !== key(points[(i + points.length - 1) % points.length])
			)
		);
	}
	return [clean(lower), clean(upper)];
}

export function range(ring: Ring, axis: Point) {
	const first = dot(ring[0], axis);
	let min = first;
	let max = first;
	for (const p of ring) {
		const value = dot(p, axis);
		if (value < min) min = value;
		if (value > max) max = value;
	}
	return [min, max] as const;
}

export function boundingBox(ring: Ring) {
	const boxes = edges(ring).map(([a, b]) => {
		const axis = delta(b, a);
		const normal = left(axis);
		const along = range(ring, axis);
		const across = range(ring, normal);
		const width = along[1] - along[0];
		const depth = across[1] - across[0];
		return { axis, normal, width, depth, area: width * depth, norm: norm2(axis) };
	});
	return boxes.reduce((best, box) => (box.area * best.norm < best.area * box.norm ? box : best));
}

function path(ring: Ring): Path64 {
	return ring.map(([x, y]) => ({ x: Number(x), y: Number(y) }));
}

export function differenceArea(subject: readonly Ring[], clips: readonly Ring[], quantum: number) {
	return (
		Math.abs(areaPaths(difference(subject.map(path), clips.map(path), FillRule.NonZero))) *
		quantum ** 2
	);
}

export function intersectionArea(a: Ring, b: Ring, quantum: number) {
	return Math.abs(areaPaths(intersect([path(a)], [path(b)], FillRule.NonZero))) * quantum ** 2;
}

export function joinRings(a: Ring, b: Ring): Ring | undefined {
	const paths = union([path(a), path(b)], FillRule.NonZero);
	if (paths.length !== 1) return;
	return canonical(paths[0].map(({ x, y }) => [BigInt(x), BigInt(y)]));
}

export function simpleRing(ring: Ring) {
	if (ring.length < 3 || area2(ring) <= 0n || new Set(ring.map(key)).size !== ring.length)
		return false;
	const sides = edges(ring);
	const opposite = (a: bigint, b: bigint) => (a < 0n && b > 0n) || (a > 0n && b < 0n);
	for (const [i, [a, b]] of sides.entries()) {
		const ab = delta(b, a);
		const next = ring[(i + 2) % ring.length];
		if (cross(ab, delta(next, b)) === 0n && dot(ab, delta(next, b)) < 0n) return false;
		for (let j = i + 2; j < sides.length; j++) {
			if (i === 0 && j === sides.length - 1) continue;
			const [c, d] = sides[j];
			const cd = delta(d, c);
			if (
				onSide(a, c, d) ||
				onSide(b, c, d) ||
				onSide(c, a, b) ||
				onSide(d, a, b) ||
				(opposite(cross(ab, delta(c, a)), cross(ab, delta(d, a))) &&
					opposite(cross(cd, delta(a, c)), cross(cd, delta(b, c))))
			)
				return false;
		}
	}
	return true;
}

export function hull(ring: Ring): Ring {
	const sorted = [...ring].sort(([x, y], [u, v]) =>
		x < u ? -1 : x > u ? 1 : y < v ? -1 : Number(y > v)
	);
	const chain = (points: Ring) => {
		const out: Point[] = [];
		for (const point of points) {
			while (out.length > 1) {
				const a = out[out.length - 2];
				const b = out[out.length - 1];
				if (cross(delta(b, a), delta(point, b)) > 0n) break;
				out.pop();
			}
			out.push(point);
		}
		return out.slice(0, -1);
	};
	return canonical([...chain(sorted), ...chain(sorted.reverse())]);
}

export function onSide(p: Point, a: Point, b: Point, tolerance = 0n) {
	const line = delta(b, a);
	const offset = delta(p, a);
	const along = dot(offset, line);
	const squared = norm2(line);
	return (
		squared > 0n &&
		along >= 0n &&
		along <= squared &&
		cross(line, offset) ** 2n <= tolerance ** 2n * squared
	);
}

export function convex(ring: Ring) {
	return (
		ring.length >= 3 &&
		area2(ring) > 0n &&
		new Set(ring.map(key)).size === ring.length &&
		edges(ring).every(([a, b]) => ring.every((p) => cross(delta(b, a), delta(p, a)) >= 0n))
	);
}
