import { isSegmentIntersection, type Vec2 } from '../../core/geometry';

const pointStride = /* Exact arithmetic: two packed coordinates per vertex. */ 2;
const endY = /* Exact arithmetic: Y of a segment endpoint relative to its start. */ 3;

function overlaps(a: number, b: number, c: number, d: number) {
	return Math.max(a, b) >= Math.min(c, d) && Math.max(c, d) >= Math.min(a, b);
}

function point(xy: ArrayLike<number>, index: number): Vec2 {
	return [xy[index], xy[index + 1]];
}

function isMonotone(xy: ArrayLike<number>, coordinate: number) {
	const sign = Math.sign(xy[coordinate + pointStride] - xy[coordinate]);
	if (sign === 0) return false;
	for (let i = coordinate + pointStride; i < xy.length; i += 2)
		if (sign * (xy[i] - xy[i - 2]) <= 0) return false;
	return true;
}

export function readCrossing(xy: ArrayLike<number>) {
	if (
		isMonotone(xy, /* Exact arithmetic: packed X coordinate. */ 0) ||
		isMonotone(xy, /* Exact arithmetic: packed Y coordinate. */ 1)
	)
		return undefined;
	for (let i = 0; i + endY < xy.length; i += 2) {
		const ax = xy[i];
		const ay = xy[i + 1];
		const bx = xy[i + 2];
		const by = xy[i + 3];
		for (
			let j = i + /* Exact arithmetic: skip the segment sharing the downstream node. */ 4;
			j + endY < xy.length;
			j += 2
		) {
			if (!overlaps(ax, bx, xy[j], xy[j + 2]) || !overlaps(ay, by, xy[j + 1], xy[j + 3])) continue;
			const a: Vec2 = [ax, ay];
			const b: Vec2 = [bx, by];
			const c = point(xy, j);
			const d = point(xy, j + pointStride);
			if (isSegmentIntersection(a, b, c, d)) return { i, j, a, b, c, d };
		}
	}
	return undefined;
}

function sharedPoint({ a, b, c, d }: NonNullable<ReturnType<typeof readCrossing>>): Vec2 {
	const ux = b[0] - a[0];
	const uy = b[1] - a[1];
	const vx = d[0] - c[0];
	const vy = d[1] - c[1];
	const det = ux * vy - uy * vx;
	if (det !== 0) {
		const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / det;
		return [Math.round(a[0] + t * ux), Math.round(a[1] + t * uy)];
	}
	// A collinear intersection contains an end of at least one of the segments.
	if (isSegmentIntersection(a, b, d, d)) return d;
	if (isSegmentIntersection(a, b, c, c)) return c;
	if (isSegmentIntersection(c, d, a, a)) return a;
	return b;
}

function append(xy: number[], x: number, y: number) {
	if (xy[xy.length - 2] !== x || xy[xy.length - 1] !== y) xy.push(x, y);
}

export function cutCrossings(input: Int32Array) {
	let nodesMm = input;
	const necks = [];
	let crossing = readCrossing(nodesMm);
	while (crossing) {
		const { i, j } = crossing;
		const [x, y] = sharedPoint(crossing);
		const ring = [x, y];
		for (let index = i + pointStride; index <= j; index += 2)
			append(ring, nodesMm[index], nodesMm[index + 1]);
		append(ring, x, y);
		const kept = Array.from(nodesMm.slice(0, i + pointStride));
		append(kept, x, y);
		for (let index = j + pointStride; index < nodesMm.length; index += 2)
			append(kept, nodesMm[index], nodesMm[index + 1]);
		necks.push(
			Object.freeze({
				ringMm: Int32Array.from(ring),
				neck: Object.freeze([i / 2, j / 2] as const)
			})
		);
		nodesMm = Int32Array.from(kept);
		crossing = readCrossing(nodesMm);
	}
	return { nodesMm, necks };
}
