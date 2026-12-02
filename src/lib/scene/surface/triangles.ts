import { ShapeUtils, Vector2 } from 'three/webgpu';
import { resolveExtrusionProfile } from '../../core/object';
import type { Drawable } from './surfaces';

/** Counts submitted faces of the given drawables using the stage's extrusion rules.
 * Hidden, wire-only and placeholder parts contribute zero fill triangles. */
export function readDrawableTriangleCount(drawables: readonly Drawable[]): number {
	let total = 0;
	for (const { shape, visible, fillVisible } of drawables) {
		if (visible === false || fillVisible === false) continue;
		if (shape.kind === 'mesh') {
			total += shape.indices.length / /* Exact arithmetic: vertices per triangle. */ 3;
			continue;
		}
		const { ring, base, top } = resolveExtrusionProfile(shape);
		const points = ring.map(([x, y]) => new Vector2(x, y));
		if (ShapeUtils.isClockWise(points)) points.reverse();
		const caps = ShapeUtils.triangulateShape(points, []).length;
		const sides = points.length === 2 ? 1 : points.length;
		total += top === base ? caps : 2 * (caps + sides);
	}
	return total;
}
