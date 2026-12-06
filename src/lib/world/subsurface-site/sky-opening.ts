import {
	interpolation,
	measurePolygon,
	type Bounds3,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { clipPlan } from './section-plan';

export type SkyObstruction = Readonly<{
	id: string;
	bounds: Bounds3;
	triangles: readonly (readonly [Vec3, Vec3, Vec3])[];
}>;

function readElevatedPlan(face: readonly Vec3[], minimumZ: number): Vec2[] {
	const projected: Vec2[] = [];
	for (const [i, a] of face.entries()) {
		const b = face[(i + 1) % face.length];
		const start = a[2] - minimumZ;
		const end = b[2] - minimumZ;
		if (start >= 0) projected.push([a[0], a[1]]);
		if (start * end < 0) {
			const [x, y] = interpolation(a, b, start / (start - end));
			projected.push([x, y]);
		}
	}
	return projected;
}

export function readOpeningOverlap(ring: readonly Vec2[], { min, max }: Bounds3) {
	const clipped = [
		([x]: Vec2) => x - min[0],
		([x]: Vec2) => max[0] - x,
		([, y]: Vec2) => y - min[1],
		([, y]: Vec2) => max[1] - y
	].reduce((piece, signed) => clipPlan(piece, signed), ring);
	return clipped.length >= 3 && Math.abs(measurePolygon(clipped).area) > 0;
}

export function obstructsSky(sky: Bounds3, { bounds, triangles }: SkyObstruction) {
	if (sky.min.some((low, axis) => low > bounds.max[axis] || sky.max[axis] < bounds.min[axis]))
		return false;
	return triangles.some((triangle) =>
		readOpeningOverlap(readElevatedPlan(triangle, sky.min[2]), sky)
	);
}
