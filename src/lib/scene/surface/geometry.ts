import earcut from 'earcut';
import { readShapeArrays, type ShapeArrays } from '../../core/mesh';
import type { Shape } from '../../core/object';

/** Projects a shape with the same cap triangulation revision and order as Three r187. */
export function shapeArrays(shape: Shape): ShapeArrays {
	return readShapeArrays(shape, earcut);
}
