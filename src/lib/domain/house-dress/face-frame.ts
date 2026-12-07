import type { Vec2, Vec3 } from '../../core/geometry';

export type DressFaceFrame = Readonly<{
	origin: Vec3;
	across: Vec3;
	normal: Vec3;
	size: Vec2;
	outline: readonly Vec2[];
}>;

const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (a: Vec3): Vec3 => {
	const length = Math.hypot(...a);
	return [a[0] / length, a[1] / length, a[2] / length];
};

/** A planar frame with its first edge as the across axis. */
// Exact arithmetic: Newell normal and the outline's bounding origin.
export function readDressFaceFrame(ring: readonly Vec3[]): DressFaceFrame | undefined {
	if (ring.length < 3) return undefined;
	const newell = ring.reduce<Vec3>(
		(sum, p, i) => {
			const q = ring[(i + 1) % ring.length];
			return [
				sum[0] + (p[1] - q[1]) * (p[2] + q[2]),
				sum[1] + (p[2] - q[2]) * (p[0] + q[0]),
				sum[2] + (p[0] - q[0]) * (p[1] + q[1])
			];
		},
		/* Exact arithmetic: initial sum of XYZ coordinates. */ [0, 0, 0]
	);
	if (!(Math.hypot(...newell) > 0)) return undefined;
	const normal = unit(newell);
	const edge = subtract(ring[1], ring[0]);
	const along = dot(edge, normal);
	const flat = subtract(edge, [normal[0] * along, normal[1] * along, normal[2] * along]);
	if (!(Math.hypot(...flat) > 0)) return undefined;
	const across = unit(flat);
	const up = cross(normal, across);
	const local = ring.map((p): Vec2 => [
		dot(subtract(p, ring[0]), across),
		dot(subtract(p, ring[0]), up)
	]);
	const [u0, v0] = [Math.min(...local.map(([u]) => u)), Math.min(...local.map(([, v]) => v))];
	const outline = local.map(([u, v]): Vec2 => [u - u0, v - v0]);
	const size: Vec2 = [Math.max(...outline.map(([u]) => u)), Math.max(...outline.map(([, v]) => v))];
	if (!(size[0] > 0 && size[1] > 0)) return undefined;
	const origin: Vec3 = /* Exact arithmetic: XYZ coordinate indices. */ [0, 1, 2].map(
		(k) => ring[0][k] + across[k] * u0 + up[k] * v0
	) as unknown as Vec3;
	return { origin, across, normal, size, outline };
}
