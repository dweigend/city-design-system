import type { Vec2, Vec3 } from '../../core/geometry';

/** An upright box: center in meters, size along the side direction, across it and up, and the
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

/** A side of a counterclockwise quad: endpoints, length, direction and outward unit normal. */
export function readWallFrame(quad: readonly Vec2[], i: number): WallFrame {
	const a = quad[i];
	const b = quad[(i + 1) % quad.length];
	const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
	const length = Math.hypot(dx, dy);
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
	const [left, bottom, right, top] = opening;
	return parts.some(
		([start, low, end, high]) =>
			left >= start - toleranceM &&
			right <= end + toleranceM &&
			bottom >= low - toleranceM &&
			top <= high + toleranceM
	);
}
