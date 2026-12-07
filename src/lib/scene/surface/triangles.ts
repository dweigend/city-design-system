import earcut from 'earcut';
import { readShapeTriangleCount } from '../../core/mesh';
import type { Drawable } from './surfaces';

/** Counts submitted faces of the given drawables using the stage's extrusion rules.
 * Hidden, wire-only and placeholder parts contribute zero fill triangles. */
export function readDrawableTriangleCount(drawables: readonly Drawable[]): number {
	let total = 0;
	for (const { shape, visible, fillVisible } of drawables) {
		if (visible === false || fillVisible === false) continue;
		total += readShapeTriangleCount(shape, earcut);
	}
	return total;
}
