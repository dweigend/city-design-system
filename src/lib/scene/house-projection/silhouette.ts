import { convexHull, type Vec2 } from '../../core/geometry';
import type { MeshShape } from '../../core/mesh';
import type { PlacedParcelHouse } from '../../world/city-growth';
import type { Drawable } from '../surface';
import { houseLevels } from './levels';

// Duplicate the vertices at creases so roof and wall normals stay independent.
export function silhouetteMesh(polygon: readonly Vec2[], base: number, top: number): MeshShape {
	const positions = [
		...polygon.flatMap(([x, y]) => [x, y, base]),
		...polygon.flatMap(([x, y]) => [x, y, top])
	];
	const indices: number[] = [];
	const baseStart = /* Exact arithmetic: the first cap starts at vertex zero. */ 0;
	const capSize = polygon.length;
	for (let i = 1; i + 1 < capSize; i++) {
		indices.push(baseStart, i + 1, i, capSize, capSize + i, capSize + i + 1);
	}
	const [second, third, fourth] = /* Exact arithmetic: wall corner offsets from its start. */ [
		1, 2, 3
	];
	for (const [i, [ax, ay]] of polygon.entries()) {
		const [bx, by] = polygon[(i + 1) % capSize];
		const start = positions.length / 3;
		positions.push(ax, ay, base, bx, by, base, bx, by, top, ax, ay, top);
		indices.push(start, start + second, start + third, start, start + third, start + fourth);
	}
	return { kind: 'mesh', positions, indices };
}

/** A coarse occupied parcel silhouette for the first paint. Its hull and height come from
 * built bodies and cost one extrusion, independently of facade and floor detail. */
export function projectOccupiedHouseSilhouette(
	{ space, build, groundZ }: PlacedParcelHouse,
	toLocal: (x: number, y: number) => Vec2
): Drawable[] {
	const { bodies } = build.geometry;
	if (!bodies.length) return [];
	const polygon = convexHull(bodies.flatMap(({ footprintM }) => footprintM)).map(([x, y]) =>
		toLocal(x, y)
	);
	const base = Math.min(groundZ, ...bodies.map(({ bounds }) => bounds.min[2]));
	const top = Math.max(...bodies.map(({ bounds }) => bounds.max[2]));
	return [
		{
			...houseLevels.silhouette.surfaces.mass,
			id: space.id + '/occupied-silhouette',
			shape: silhouetteMesh(polygon, base, top)
		}
	];
}
