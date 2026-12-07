import { convexHull, type Vec2, type Vec3 } from '../../core/geometry';

function readExtents(points: readonly Vec2[], [x, y]: Vec2, [u, v]: Vec2) {
	const projected = points.map(([a, b]) => (a - u) * x + (b - v) * y);
	return [Math.min(...projected), Math.max(...projected)] as const;
}

/** Measures the worst horizontal projection against the receiver's width in that direction. */
export function measureBodyOverhang(
	projecting: readonly Vec3[],
	receiver: readonly Vec3[],
	[x, y]: Vec3
) {
	const xy = ([x, y]: Vec3): Vec2 => [x, y];
	const support = convexHull(receiver.map(xy));
	const body = convexHull(projecting.map(xy));
	const contact: Vec2 = [x, y];
	const minimum = /* Exact arithmetic: a planar hull requires three vertices. */ 3;
	if (support.length < minimum || body.length < minimum) return;
	let worst = {
		ratio: /* Exact arithmetic: zero excess when contained. */ 0,
		leverArmM: /* Exact arithmetic: no overhang lever. */ 0
	};
	// The supporting directions of H + r(H − H) are the edge normals of H and their opposites.
	for (const [i, [u, v]] of support.entries()) {
		const [a, b] = support[(i + 1) % support.length];
		const length = Math.hypot(a - u, b - v);
		const axis: Vec2 = [(b - v) / length, (u - a) / length];
		const [first, last] = readExtents(support, axis, contact);
		const [near, far] = readExtents(body, axis, contact);
		const ratio = Math.max(first - near, far - last) / (last - first);
		if (ratio > worst.ratio)
			worst = { ratio, leverArmM: Math.abs(near + far) / /* Exact arithmetic: midpoint. */ 2 };
	}
	return worst;
}
