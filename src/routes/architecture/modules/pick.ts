import type { Vec2, Vec3 } from '../../../lib/core/geometry';
import { readModulePrism } from './parts';
import { readGrowthBays, readModules, type Bay, type ModuleGrid } from './study';

type Ray = Readonly<{ origin: Vec3; direction: Vec3 }>;
type Prism = Readonly<{ polygon: readonly Vec2[]; base: number; top: number }>;

/** Clips the ray parameter range [near, far] by one half-space `(p - point) · normal >= 0`. */
function clip(range: [number, number], ray: Ray, point: Vec3, normal: Vec3) {
	const along = ray.direction.reduce((sum, value, i) => sum + value * normal[i], 0);
	const offset = ray.origin.reduce((sum, value, i) => sum + (value - point[i]) * normal[i], 0);
	if (along === 0) {
		if (offset < 0) range[0] = Infinity;
		return;
	}
	const t = -offset / along;
	if (along > 0) range[0] = Math.max(range[0], t);
	else range[1] = Math.min(range[1], t);
}

/** Distance along the ray to a convex counterclockwise prism, or Infinity for a miss. */
export function readPrismDistance(ray: Ray, { polygon, base, top }: Prism) {
	const range: [number, number] = [0, Infinity];
	clip(range, ray, [0, 0, base], [0, 0, 1]);
	clip(range, ray, [0, 0, top], [0, 0, -1]);
	for (const [i, [x, y]] of polygon.entries()) {
		const [u, v] = polygon[(i + 1) % polygon.length];
		clip(range, ray, [x, y, 0], [-(v - y), u - x, 0]);
	}
	return range[0] <= range[1] ? range[0] : Infinity;
}

/** The nearest module or growth bay along a camera ray, tested on the displayed module bodies. */
export function pickBay(
	grid: ModuleGrid,
	occupied: ReadonlySet<string>,
	ray: Ray
): Bay | undefined {
	let nearest = Infinity;
	let found: Bay | undefined;
	for (const { cellId, storey } of [
		...readModules(grid, occupied),
		...readGrowthBays(grid, occupied)
	]) {
		const distance = readPrismDistance(ray, readModulePrism(grid, { cellId, storey }));
		if (distance < nearest) {
			nearest = distance;
			found = { cellId, storey };
		}
	}
	return found;
}
