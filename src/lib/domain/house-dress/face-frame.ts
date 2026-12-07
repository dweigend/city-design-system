import type { Vec2, Vec3 } from '../../core/geometry';

export type DressFaceFrame = Readonly<{
	origin: Vec3;
	across: Vec3;
	normal: Vec3;
	size: Vec2;
	outline: readonly Vec2[];
}>;

const subtract = (vector: Vec3, other: Vec3): Vec3 => [
	vector[0] - other[0],
	vector[1] - other[1],
	vector[2] - other[2]
];
const dot = (vector: Vec3, other: Vec3) =>
	vector[0] * other[0] + vector[1] * other[1] + vector[2] * other[2];
const cross = (vector: Vec3, other: Vec3): Vec3 => [
	vector[1] * other[2] - vector[2] * other[1],
	vector[2] * other[0] - vector[0] * other[2],
	vector[0] * other[1] - vector[1] * other[0]
];
const unit = (vector: Vec3): Vec3 => {
	const length = Math.hypot(...vector);
	return [vector[0] / length, vector[1] / length, vector[2] / length];
};

/** A planar frame with its first edge as the across axis. */
// Exact arithmetic: Newell normal and the outline's bounding origin.
export function readDressFaceFrame(ring: readonly Vec3[]): DressFaceFrame | undefined {
	if (ring.length < 3) return undefined;
	const newell = ring.reduce<Vec3>(
		(sum, vertex, vertexIndex) => {
			const nextVertex = ring[(vertexIndex + 1) % ring.length];
			return [
				sum[0] + (vertex[1] - nextVertex[1]) * (vertex[2] + nextVertex[2]),
				sum[1] + (vertex[2] - nextVertex[2]) * (vertex[0] + nextVertex[0]),
				sum[2] + (vertex[0] - nextVertex[0]) * (vertex[1] + nextVertex[1])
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
	const local = ring.map((vertex): Vec2 => [
		dot(subtract(vertex, ring[0]), across),
		dot(subtract(vertex, ring[0]), up)
	]);
	const [minimumAcross, minimumUp] = [
		Math.min(...local.map(([acrossM]) => acrossM)),
		Math.min(...local.map(([, upM]) => upM))
	];
	const outline = local.map(([acrossM, upM]): Vec2 => [acrossM - minimumAcross, upM - minimumUp]);
	const size: Vec2 = [
		Math.max(...outline.map(([acrossM]) => acrossM)),
		Math.max(...outline.map(([, upM]) => upM))
	];
	if (!(size[0] > 0 && size[1] > 0)) return undefined;
	const origin: Vec3 = /* Exact arithmetic: XYZ coordinate indices. */ [0, 1, 2].map(
		(coordinateIndex) =>
			ring[0][coordinateIndex] +
			across[coordinateIndex] * minimumAcross +
			up[coordinateIndex] * minimumUp
	) as unknown as Vec3;
	return { origin, across, normal, size, outline };
}
