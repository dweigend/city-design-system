import type { Vec2 } from '../geometry';
import type { Shape } from './object';

type Primitive = Exclude<Shape, { kind: 'mesh' }>;

/** Returns a detached XY ring in input order and Z limits in meters.
 * Drops points identical to their next neighbor around the ring, including at the seam.
 */
export function resolveExtrusionProfile(shape: Primitive): {
	ring: Vec2[];
	base: number;
	top: number;
} {
	const { polygon, base, top } = shape.kind === 'box' ? boxProfile(shape) : shape;
	const ring: Vec2[] = [];
	for (const [i, [x, y]] of polygon.entries()) {
		const [nextX, nextY] = polygon[(i + 1) % polygon.length];
		if (x !== nextX || y !== nextY) ring.push([x, y]);
	}
	return { ring, base, top };
}

function boxProfile({ center, size, rotation }: Extract<Primitive, { kind: 'box' }>) {
	const [cx, cy, cz] = center;
	const [width, depth, height] = size;
	const cos = Math.cos(rotation);
	const sin = Math.sin(rotation);
	const polygon = /* Exact arithmetic: corner signs of an axis-aligned rectangle. */ [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	].map(([sideX, sideY]): Vec2 => {
		const x = (sideX * width) / 2;
		const y = (sideY * depth) / 2;
		return [cx + x * cos - y * sin, cy + x * sin + y * cos];
	});
	return { polygon, base: cz - height / 2, top: cz + height / 2 };
}
