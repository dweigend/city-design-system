import { cells, fullZone, inZone, isSolid, type Grid, type ZoneZ } from './extract';

type Point = readonly [number, number];
const resolution = 256;
const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2] as const);
const faces = [
	[0, 1, 3, 2],
	[4, 5, 7, 6],
	[0, 1, 5, 4],
	[2, 3, 7, 6],
	[0, 2, 6, 4],
	[1, 3, 7, 5]
] as const;

function camera(bearing: number, elevation: number) {
	const project = (x: number, y: number, z: number): Point => [
		Math.cos(bearing) * x + Math.sin(bearing) * y,
		-Math.sin(elevation) * Math.sin(bearing) * x +
			Math.sin(elevation) * Math.cos(bearing) * y +
			Math.cos(elevation) * z
	];
	const bounds = corners.map(([x, y, z]) => project(25 * x - 12.5, 25 * y - 12.5, 30 * z));
	const minX = Math.min(...bounds.map((p) => p[0]));
	const minY = Math.min(...bounds.map((p) => p[1]));
	const width = Math.max(...bounds.map((p) => p[0])) - minX;
	const height = Math.max(...bounds.map((p) => p[1])) - minY;
	const scale = resolution / Math.max(width, height);

	return cells.map(([x, y, z]) =>
		corners.map(([dx, dy, dz]): Point => {
			const [u, v] = project(5 * (x + dx - 0.5), 5 * (y + dy - 0.5), 3 * (z + dz));
			return [
				(u - minX - width / 2) * scale + resolution / 2,
				(v - minY - height / 2) * scale + resolution / 2
			];
		})
	);
}

const cameras = [camera(-Math.PI / 5, Math.PI / 8), camera(-Math.PI / 2, 0)];

function cross([ax, ay]: Point, [bx, by]: Point, x: number, y: number) {
	return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function rasterize(mask: Uint8Array, [a, b, c, d]: readonly Point[]) {
	const area = cross(a, b, c[0], c[1]);
	if (Math.abs(area) < 1e-8) return;
	const winding = Math.sign(area);
	const xs = [a[0], b[0], c[0], d[0]];
	const ys = [a[1], b[1], c[1], d[1]];
	const maxX = Math.min(resolution - 1, Math.floor(Math.max(...xs) - 0.5));
	const maxY = Math.min(resolution - 1, Math.floor(Math.max(...ys) - 0.5));

	for (let y = Math.max(0, Math.ceil(Math.min(...ys) - 0.5)); y <= maxY; y++)
		for (let x = Math.max(0, Math.ceil(Math.min(...xs) - 0.5)); x <= maxX; x++) {
			const index = x + y * resolution;
			if (mask[index]) continue;
			if (
				winding * cross(a, b, x + 0.5, y + 0.5) >= 0 &&
				winding * cross(b, c, x + 0.5, y + 0.5) >= 0 &&
				winding * cross(c, d, x + 0.5, y + 0.5) >= 0 &&
				winding * cross(d, a, x + 0.5, y + 0.5) >= 0
			)
				mask[index] = 1;
		}
}

export function readSilhouettes(grid: Grid, zone = fullZone): readonly Uint8Array[] {
	return cameras.map((projected) => {
		const mask = new Uint8Array(resolution ** 2);
		for (const [index, cell] of cells.entries())
			if (inZone(cell, zone) && isSolid(grid[index]))
				for (const face of faces)
					rasterize(
						mask,
						face.map((corner) => projected[index][corner])
					);
		return mask;
	});
}

export function silhouetteIou(a: Uint8Array, b: Uint8Array): number {
	let intersection = 0;
	let union = 0;
	for (let i = 0; i < a.length; i++) {
		intersection += a[i] & b[i];
		union += a[i] | b[i];
	}
	return union ? intersection / union : 1;
}
