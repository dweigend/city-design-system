import type { Vec2, Vec3 } from '../../core/geometry';

/** An upright box: centre in meters, size along the side direction, across it and up, and the
 * side direction in radians about Z. */
export type DressBox = Readonly<{ center: Vec3; size: Vec3; rotation: number }>;

export type WallFrame = Readonly<{
	a: Vec2;
	b: Vec2;
	length: number;
	rotation: number;
	normal: Vec2;
	at: (fraction: number, offsetM: number) => Vec2;
}>;

export type WallRectangle = readonly [left: number, bottom: number, right: number, top: number];

export type WallExposure = Readonly<{
	rectangles: readonly WallRectangle[];
	toleranceM: number;
}>;

function assertValidRectangle([left, bottom, right, top]: WallRectangle): void {
	if (
		!Number.isFinite(left) ||
		!Number.isFinite(bottom) ||
		!Number.isFinite(right) ||
		!Number.isFinite(top) ||
		left > right ||
		bottom > top
	) {
		throw new RangeError(
			'Wall rectangle bounds must be finite and ordered (left <= right, bottom <= top)'
		);
	}
}

/** A side of a counterclockwise quad: endpoints, length, direction and outward unit normal. */
export function readWallFrame(quad: readonly Vec2[], i: number): WallFrame {
	if (
		quad.length < /* Exact arithmetic: minimum points of a segment. */ 2 ||
		!Number.isInteger(i) ||
		i < 0 ||
		i >= quad.length
	) {
		throw new RangeError('Wall frame index out of range');
	}
	const a = quad[i];
	const b = quad[(i + 1) % quad.length];
	if (
		!Number.isFinite(a[0]) ||
		!Number.isFinite(a[1]) ||
		!Number.isFinite(b[0]) ||
		!Number.isFinite(b[1])
	) {
		throw new RangeError('Wall frame endpoints must be finite');
	}
	const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
	const length = Math.hypot(dx, dy);
	if (!Number.isFinite(length) || length === 0) {
		throw new RangeError('Wall frame endpoints must be distinct');
	}
	return {
		a,
		b,
		length,
		rotation: Math.atan2(dy, dx),
		normal: [dy / length, -dx / length] as Vec2,
		at: (t: number, out: number): Vec2 => [
			a[0] + dx * t + (dy / length) * out,
			a[1] + dy * t - (dx / length) * out
		]
	};
}

export function fitsOpening(
	parts: readonly WallRectangle[],
	opening: WallRectangle,
	toleranceM: number
): boolean {
	if (!Number.isFinite(toleranceM) || toleranceM < 0) {
		throw new RangeError('Opening fit tolerance must be finite and non-negative');
	}
	assertValidRectangle(opening);
	const [left, bottom, right, top] = opening;
	for (const part of parts) assertValidRectangle(part);
	return parts.some(
		([start, low, end, high]) =>
			left >= start - toleranceM &&
			right <= end + toleranceM &&
			bottom >= low - toleranceM &&
			top <= high + toleranceM
	);
}
