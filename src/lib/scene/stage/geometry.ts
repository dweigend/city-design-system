import { ShapeUtils, Vector2 } from 'three/webgpu';
import { resolveExtrusionProfile, type Shape } from '../../core/object';

export function shapeArrays(shape: Shape): {
	positions: readonly number[];
	indices: readonly number[];
} {
	if (shape.kind === 'mesh') return { positions: shape.positions, indices: shape.indices };
	const { ring, base, top } = resolveExtrusionProfile(shape);
	return prismArrays(
		ring.map(([x, y]) => new Vector2(x, y)),
		base,
		top
	);
}

function prismArrays(ring: Vector2[], base: number, top: number) {
	if (ShapeUtils.isClockWise(ring)) ring.reverse();
	const caps = ShapeUtils.triangulateShape(ring, []);
	if (top === base)
		return { positions: ring.flatMap(({ x, y }) => [x, y, top]), indices: caps.flat() };
	const n = ring.length;
	const positions = [base, top].flatMap((height) => ring.flatMap(({ x, y }) => [x, y, height]));
	const indices = caps.flatMap(([a, b, c]) => [c, b, a, a + n, b + n, c + n]);
	const sides = n === /* Exact arithmetic: a two-point path represents one segment. */ 2 ? 1 : n;
	for (let a = 0; a < sides; a += 1) {
		const b = (a + 1) % n;
		indices.push(a, b, b + n, a, b + n, a + n);
	}
	return { positions, indices };
}
