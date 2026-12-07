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
export function readWallFrame(quad: readonly Vec2[], edgeIndex: number): WallFrame {
	const start = quad[edgeIndex];
	const end = quad[(edgeIndex + 1) % quad.length];
	const [deltaEast, deltaNorth] = [end[0] - start[0], end[1] - start[1]];
	const length = Math.hypot(deltaEast, deltaNorth);
	return {
		a: start,
		b: end,
		length,
		rotation: Math.atan2(deltaNorth, deltaEast),
		normal: [deltaNorth / length, -deltaEast / length] as Vec2,
		at: (fraction: number, offsetM: number): Vec2 => [
			start[0] + deltaEast * fraction + (deltaNorth / length) * offsetM,
			start[1] + deltaNorth * fraction - (deltaEast / length) * offsetM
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
