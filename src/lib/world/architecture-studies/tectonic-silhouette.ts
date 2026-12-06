import { defaults } from '../../../config/tectonic-studies';
import type { Vec2, Vec3 } from '../../core/geometry';
import { half, quadrant } from './tectonic-parts';

const resolution = defaults.silhouettePixels;
const corners = /* Exact arithmetic: eight unit cube corners and six consistently wound faces. */ [
	[0, 0, 0],
	[1, 0, 0],
	[0, 1, 0],
	[1, 1, 0],
	[0, 0, 1],
	[1, 0, 1],
	[0, 1, 1],
	[1, 1, 1]
] as const;
const faces = /* Exact arithmetic: vertex indices of the six unit cube sides. */ [
	[0, 1, 3, 2],
	[4, 5, 7, 6],
	[0, 1, 5, 4],
	[2, 3, 7, 6],
	[0, 2, 6, 4],
	[1, 3, 7, 5]
] as const;
const views = /* Exact arithmetic: the diagonal and side projection angles of the fixture. */ [
	[
		-Math.PI / /* Exact arithmetic: fixed diagonal view angle denominator. */ 5,
		Math.PI / /* Exact arithmetic: fixed elevation angle denominator. */ 8
	],
	[-quadrant, 0]
] as const;

function projectedCells(cells: readonly Vec3[], bearing: number, elevation: number) {
	const project = (x: number, y: number, z: number): Vec2 => [
		Math.cos(bearing) * x + Math.sin(bearing) * y,
		-Math.sin(elevation) * Math.sin(bearing) * x +
			Math.sin(elevation) * Math.cos(bearing) * y +
			Math.cos(elevation) * z
	];
	const outlines = cells.map(([x, y, z]) =>
		corners.map(([dx, dy, dz]) =>
			project(
				defaults.tectonicCellM * (x + dx),
				defaults.tectonicCellM * (y + dy),
				defaults.storeyM * (z + dz)
			)
		)
	);
	const points = outlines.flat();
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	const width = Math.max(...xs) - Math.min(...xs);
	const height = Math.max(...ys) - Math.min(...ys);
	const scale = resolution / Math.max(width, height);
	const mid: Vec2 = [Math.min(...xs) + width * half, Math.min(...ys) + height * half];
	return outlines.map((outline) =>
		outline.map(([x, y]): Vec2 => [
			(x - mid[0]) * scale + resolution * half,
			(y - mid[1]) * scale + resolution * half
		])
	);
}

function cross([ax, ay]: Vec2, [bx, by]: Vec2, x: number, y: number) {
	return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function fillFace(mask: Uint8Array, ring: readonly Vec2[]) {
	const area = cross(ring[0], ring[1], ...ring[2]);
	if (Math.abs(area) < defaults.projectionEpsilon) return;
	const winding = Math.sign(area);
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	const maxX = Math.min(resolution - 1, Math.floor(Math.max(...xs) - half));
	const maxY = Math.min(resolution - 1, Math.floor(Math.max(...ys) - half));
	for (let y = Math.max(0, Math.ceil(Math.min(...ys) - half)); y <= maxY; y++)
		for (let x = Math.max(0, Math.ceil(Math.min(...xs) - half)); x <= maxX; x++) {
			const inside = ring.every(
				(point, i) => winding * cross(point, ring[(i + 1) % ring.length], x + half, y + half) >= 0
			);
			if (inside) mask[x + y * resolution] = 1;
		}
}

function silhouette(projected: readonly (readonly Vec2[])[], mask: readonly boolean[]) {
	const pixels = new Uint8Array(resolution ** 2);
	for (const [i, outline] of projected.entries()) {
		if (!mask[i]) continue;
		for (const face of faces)
			fillFace(
				pixels,
				face.map((corner) => outline[corner])
			);
	}
	return pixels;
}

function intersectionOverUnion(a: ArrayLike<boolean | number>, b: ArrayLike<boolean | number>) {
	let shared = 0;
	let total = 0;
	for (let i = 0; i < a.length; i++) {
		shared += Number(Boolean(a[i]) && Boolean(b[i]));
		total += Number(Boolean(a[i]) || Boolean(b[i]));
	}
	return total ? shared / total : 1;
}

export function measureFixtureIou(
	cells: readonly Vec3[],
	reference: readonly string[],
	resolved: readonly string[]
) {
	const a = reference.map((tile) => tile !== 'air');
	const b = resolved.map((tile) => tile !== 'air');
	return {
		occupancy: intersectionOverUnion(a, b),
		silhouettes: views.map(([bearing, elevation]) => {
			const projected = projectedCells(cells, bearing, elevation);
			return intersectionOverUnion(silhouette(projected, a), silhouette(projected, b));
		})
	};
}
