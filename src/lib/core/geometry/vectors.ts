export type Vec2 = readonly [x: number, y: number];

export type Vec3 = readonly [x: number, y: number, z: number];

export function isFiniteVector(value: unknown, arity: 2 | 3): boolean {
	if (!Array.isArray(value) || value.length !== arity) return false;
	for (let i = 0; i < arity; i++)
		if (!Object.hasOwn(value, i) || !Number.isFinite(value[i])) return false;
	return true;
}

export type Bounds3 = { readonly min: Vec3; readonly max: Vec3 };

export function sum([ax, ay, az]: Vec3, [bx, by, bz]: Vec3): Vec3 {
	return [ax + bx, ay + by, az + bz];
}

export function displacement(from: Vec3, to: Vec3): Vec3 {
	return [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
}

export function scaled([x, y, z]: Vec3, factor: number): Vec3 {
	return [x * factor, y * factor, z * factor];
}

export function dotProduct(a: Vec3, b: Vec3): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function measureOffsetDot(vector: Vec3, from: Vec3, to: Vec3): number {
	return (
		vector[0] * (to[0] - from[0]) + vector[1] * (to[1] - from[1]) + vector[2] * (to[2] - from[2])
	);
}

export function crossProduct(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function readLoopAreaVector(loop: readonly Vec3[]): Vec3 {
	let x = 0;
	let y = 0;
	let z = 0;
	const origin = loop[0];
	let a = origin;
	for (let i = 0; i < loop.length; i++) {
		const b = i + 1 < loop.length ? loop[i + 1] : origin;
		const ax = a[0] - origin[0],
			ay = a[1] - origin[1],
			az = a[2] - origin[2];
		const bx = b[0] - origin[0],
			by = b[1] - origin[1],
			bz = b[2] - origin[2];
		x += ay * bz - az * by;
		y += az * bx - ax * bz;
		z += ax * by - ay * bx;
		a = b;
	}
	return [x, y, z];
}

export function length(vector: Vec3): number {
	return Math.hypot(vector[0], vector[1], vector[2]);
}

export function distance(from: Vec2, to: Vec2): number;
export function distance(from: Vec3, to: Vec3): number;
export function distance(from: Vec2 | Vec3, to: Vec2 | Vec3): number {
	return Math.hypot(
		to[0] - from[0],
		to[1] - from[1],
		/* Exact arithmetic: XY points lie at zero elevation. */ (to[2] ?? 0) - (from[2] ?? 0)
	);
}

export function measurePointSegmentDistance(
	[px, py]: Vec2,
	[ax, ay]: Vec2,
	[bx, by]: Vec2
): number {
	const rx = px - ax;
	const ry = py - ay;
	const ex = bx - ax;
	const ey = by - ay;
	const span = ex * ex + ey * ey;
	if (!span) return Math.hypot(rx, ry);
	const fromA = rx * ex + ry * ey;
	if (fromA <= 0) return Math.hypot(rx, ry);
	const sx = px - bx;
	const sy = py - by;
	const fromB = -(sx * ex + sy * ey);
	if (fromB <= 0) return Math.hypot(sx, sy);
	if (fromA <= fromB) {
		const t = fromA / span;
		return Math.hypot(rx - t * ex, ry - t * ey);
	}
	const u = fromB / span;
	return Math.hypot(sx + u * ex, sy + u * ey);
}

export function readVertexMean(
	points: readonly (Vec2 | Vec3)[],
	division: 'before-sum' | 'after-sum' = 'after-sum'
): Vec2 {
	let x = 0;
	let y = 0;
	const count = points.length;
	if (division === 'before-sum') {
		for (const [u, v] of points) {
			x += u / count;
			y += v / count;
		}
		return [x, y];
	}
	for (const [u, v] of points) {
		x += u;
		y += v;
	}
	return [x / count, y / count];
}

export function unitVector([x, y, z]: Vec3): Vec3 {
	const scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
	if (scale === 0) throw new RangeError('Cannot normalize a zero-length vector');
	const scaledVector: Vec3 = [x / scale, y / scale, z / scale];
	const magnitude = length(scaledVector);
	return [scaledVector[0] / magnitude, scaledVector[1] / magnitude, scaledVector[2] / magnitude];
}

export function interpolation(from: Vec3, to: Vec3, fraction: number): Vec3 {
	const remaining = 1 - fraction;
	return [
		from[0] * remaining + to[0] * fraction,
		from[1] * remaining + to[1] * fraction,
		from[2] * remaining + to[2] * fraction
	];
}

export function bounds(points: readonly Vec3[]): Bounds3 | undefined {
	if (points.length === 0) return undefined;
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (const [x, y, z] of points) {
		min[0] = Math.min(min[0], x);
		min[1] = Math.min(min[1], y);
		min[2] = Math.min(min[2], z);
		max[0] = Math.max(max[0], x);
		max[1] = Math.max(max[1], y);
		max[2] = Math.max(max[2], z);
	}
	return { min, max };
}

export function size({ min, max }: Bounds3): Vec3 {
	return displacement(min, max);
}
