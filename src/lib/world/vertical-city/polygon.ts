import type { Vec2 } from '../../core/geometry';
import { defaults } from '../../../config/vertical-city';

export function clip(points: readonly Vec2[], side: (point: Vec2) => number): Vec2[] {
	const ring: Vec2[] = [];
	for (const [i, point] of points.entries()) {
		const next = points[(i + 1) % points.length];
		const a = side(point);
		const b = side(next);
		if (a >= 0) ring.push(point);
		if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
			const t = a / (a - b);
			ring.push([point[0] + (next[0] - point[0]) * t, point[1] + (next[1] - point[1]) * t]);
		}
	}
	return ring;
}

export function sides(ring: readonly Vec2[]) {
	return ring.map(([x, y], i) => {
		const [u, v] = ring[(i + 1) % ring.length];
		const dx = u - x;
		const dy = v - y;
		return ([a, b]: Vec2) => (dx * (b - y) - dy * (a - x)) / Math.hypot(dx, dy);
	});
}

export function contains(outer: readonly Vec2[], points: readonly Vec2[]) {
	return sides(outer).every((side) => points.every((point) => side(point) >= -defaults.toleranceM));
}

export function intersect(a: readonly Vec2[], b: readonly Vec2[]) {
	return sides(b).reduce<Vec2[]>(
		(ring, side) => clip(ring, (point) => side(point) - defaults.toleranceM),
		[...a]
	);
}

export function rectangle(
	left: number,
	right: number,
	bottom: number,
	top: number
): readonly Vec2[] {
	return [
		[left, bottom],
		[right, bottom],
		[right, top],
		[left, top]
	];
}
