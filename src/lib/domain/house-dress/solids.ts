import type { Vec2, Vec3 } from '../../core/geometry';

/** Ordered planar polygons of a closed solid, wound outward. */
export type DressFaces = Vec3[][];

// Exact arithmetic: signed volume of a closed fan-triangulated surface.
function signedVolume(faces: DressFaces): number {
	let volume = 0;
	for (const face of faces)
		for (let k = 1; k + 1 < face.length; k += 1) {
			const [a, b, c] = [face[0], face[k], face[k + 1]];
			volume +=
				a[0] * (b[1] * c[2] - b[2] * c[1]) -
				a[1] * (b[0] * c[2] - b[2] * c[0]) +
				a[2] * (b[0] * c[1] - b[1] * c[0]);
		}
	return volume;
}

/** Sweeps a planar outline by an offset into a closed solid wound outward. */
function sweep(outline: readonly Vec3[], offset: Vec3): DressFaces {
	const far = outline.map((p): Vec3 => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]]);
	const n = outline.length;
	const faces: DressFaces = [
		[...outline].reverse(),
		far,
		...outline.map((_, i) => [outline[i], outline[(i + 1) % n], far[(i + 1) % n], far[i]])
	];
	return signedVolume(faces) < 0 ? faces.map((face) => [...face].reverse()) : faces;
}

/** Sweeps a local wall figure across its wall, centered on its plane. */
export function sweepWallFigure(
	figure: readonly Vec2[],
	center: Vec3,
	along: Vec2,
	normal: Vec2,
	depth: number
): DressFaces {
	const outline = figure.map(([across, up]): Vec3 => [
		center[0] + along[0] * across - (normal[0] * depth) / 2,
		center[1] + along[1] * across - (normal[1] * depth) / 2,
		center[2] + up
	]);
	return sweep(
		outline,
		/* Exact arithmetic: sweep parallel to the ground plane. */ [
			normal[0] * depth,
			normal[1] * depth,
			0
		]
	);
}

/** A square bar of side `thickness` from a to b. */
export function buildSquareBar(a: Vec3, b: Vec3, thickness: number): DressFaces {
	if (
		!a.every(Number.isFinite) ||
		!b.every(Number.isFinite) ||
		!Number.isFinite(thickness) ||
		thickness <= 0
	) {
		throw new RangeError('Bar endpoints must be finite and thickness must be positive');
	}
	const axis: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const length = Math.hypot(...axis);
	if (!Number.isFinite(length) || length === 0) {
		throw new RangeError('Bar endpoints must be distinct');
	}
	const d: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
	const helper: Vec3 =
		Math.abs(d[2]) < 1 / 2
			? /* Exact arithmetic: positive Z axis. */ [0, 0, 1]
			: /* Exact arithmetic: positive X axis. */ [1, 0, 0];
	const cross = (p: Vec3, q: Vec3): Vec3 => [
		p[1] * q[2] - p[2] * q[1],
		p[2] * q[0] - p[0] * q[2],
		p[0] * q[1] - p[1] * q[0]
	];
	const raw = cross(helper, d);
	const size = Math.hypot(...raw);
	const v: Vec3 = [raw[0] / size, raw[1] / size, raw[2] / size];
	const w = cross(d, v);
	const corner = (j: number, k: number): Vec3 =>
		/* Exact arithmetic: XYZ coordinate indices. */ [0, 1, 2].map(
			(i) => a[i] + (j - 1 / 2) * thickness * v[i] + (k - 1 / 2) * thickness * w[i]
		) as unknown as Vec3;
	const low = /* Exact arithmetic: unit square minimum. */ 0;
	const high = /* Exact arithmetic: unit square maximum. */ 1;
	return sweep([corner(low, low), corner(high, low), corner(high, high), corner(low, high)], axis);
}
