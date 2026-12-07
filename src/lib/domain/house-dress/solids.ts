import type { Vec2, Vec3 } from '../../core/geometry';

/** Ordered planar polygons of a closed solid, wound outward. */
export type DressFaces = Vec3[][];

// Exact arithmetic: signed volume of a closed fan-triangulated surface.
function signedVolume(faces: DressFaces): number {
	let volume = 0;
	for (const face of faces)
		for (let cornerIndex = 1; cornerIndex + 1 < face.length; cornerIndex += 1) {
			const [firstVertex, secondVertex, thirdVertex] = [
				face[0],
				face[cornerIndex],
				face[cornerIndex + 1]
			];
			volume +=
				firstVertex[0] * (secondVertex[1] * thirdVertex[2] - secondVertex[2] * thirdVertex[1]) -
				firstVertex[1] * (secondVertex[0] * thirdVertex[2] - secondVertex[2] * thirdVertex[0]) +
				firstVertex[2] * (secondVertex[0] * thirdVertex[1] - secondVertex[1] * thirdVertex[0]);
		}
	return volume;
}

/** Sweeps a planar outline by an offset into a closed solid wound outward. */
function sweep(outline: readonly Vec3[], offset: Vec3): DressFaces {
	const far = outline.map((point): Vec3 => [
		point[0] + offset[0],
		point[1] + offset[1],
		point[2] + offset[2]
	]);
	const vertexCount = outline.length;
	const faces: DressFaces = [
		[...outline].reverse(),
		far,
		...outline.map((_, vertexIndex) => [
			outline[vertexIndex],
			outline[(vertexIndex + 1) % vertexCount],
			far[(vertexIndex + 1) % vertexCount],
			far[vertexIndex]
		])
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

/** A square bar of side `thickness` between two endpoints. */
export function buildSquareBar(start: Vec3, end: Vec3, thickness: number): DressFaces {
	const axis: Vec3 = [end[0] - start[0], end[1] - start[1], end[2] - start[2]];
	const length = Math.hypot(...axis);
	const axisDirection: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
	const helper: Vec3 =
		Math.abs(axisDirection[2]) < 1 / 2
			? /* Exact arithmetic: positive Z axis. */ [0, 0, 1]
			: /* Exact arithmetic: positive X axis. */ [1, 0, 0];
	const cross = (vector: Vec3, other: Vec3): Vec3 => [
		vector[1] * other[2] - vector[2] * other[1],
		vector[2] * other[0] - vector[0] * other[2],
		vector[0] * other[1] - vector[1] * other[0]
	];
	const acrossVector = cross(helper, axisDirection);
	const size = Math.hypot(...acrossVector);
	const acrossDirection: Vec3 = [
		acrossVector[0] / size,
		acrossVector[1] / size,
		acrossVector[2] / size
	];
	const upDirection = cross(axisDirection, acrossDirection);
	const corner = (acrossCorner: number, upCorner: number): Vec3 =>
		/* Exact arithmetic: XYZ coordinate indices. */ [0, 1, 2].map(
			(coordinateIndex) =>
				start[coordinateIndex] +
				(acrossCorner - 1 / 2) * thickness * acrossDirection[coordinateIndex] +
				(upCorner - 1 / 2) * thickness * upDirection[coordinateIndex]
		) as unknown as Vec3;
	const low = /* Exact arithmetic: unit square minimum. */ 0;
	const high = /* Exact arithmetic: unit square maximum. */ 1;
	return sweep([corner(low, low), corner(high, low), corner(high, high), corner(low, high)], axis);
}
