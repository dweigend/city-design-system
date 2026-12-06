import { ShapeUtils, Vector2 } from 'three';
import {
	crossProduct,
	displacement,
	dotProduct,
	readLoopAreaVector,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { TaggedBodyFace } from '../../world/architecture-graph';
import type { Drawable, Surface } from '../surface';
import { bodySurfaces } from './body-surfaces';

/** The material slot and boundary loops needed to project one face. */
export type BodyProjectionFace = Pick<TaggedBodyFace, 'parent' | 'slot' | 'outerM' | 'holesM'>;

function triangulate({ outerM, holesM }: BodyProjectionFace) {
	const origin = outerM[0];
	const normal = unitVector(readLoopAreaVector(outerM));
	const u = unitVector(displacement(origin, outerM[1]));
	const v = crossProduct(normal, u);
	const uv = (point: Vec3) => {
		const offset = displacement(origin, point);
		return new Vector2(dotProduct(offset, u), dotProduct(offset, v));
	};
	return ShapeUtils.triangulateShape(
		outerM.map(uv),
		holesM.map((hole) => hole.map(uv))
	);
}

type SurfaceMesh = { positions: number[]; indices: number[]; look: Surface };

/** Projects the accepted boundary polygons directly, with no triangulation across pocket holes. */
export function projectBodyGeometry(
	{ faces }: { readonly faces: readonly BodyProjectionFace[] },
	foundations: readonly Part[]
): Drawable[] {
	const drawings = new Map<string, SurfaceMesh>();
	const stride = /* Exact arithmetic: XYZ components per vertex. */ 3;
	for (const face of faces) {
		const id = encodeKey([face.parent, face.slot]);
		if (!Object.hasOwn(bodySurfaces, face.slot))
			throw new RangeError(`Missing body surface slot ${face.slot}`);
		const look = bodySurfaces[face.slot];
		const mesh: SurfaceMesh = drawings.get(id) ?? { positions: [], indices: [], look };
		const offset = mesh.positions.length / stride;
		mesh.positions.push(...face.outerM.flat(), ...face.holesM.flatMap((hole) => hole.flat()));
		mesh.indices.push(
			...triangulate(face).flatMap((triangle) => triangle.map((index) => offset + index))
		);
		drawings.set(id, mesh);
	}
	return [
		...foundations.map(({ id, shape }) => ({ id, shape, ...bodySurfaces.foundation })),
		...[...drawings].map(([id, { positions, indices, look }]): Drawable => ({
			id,
			...look,
			shape: { kind: 'mesh', positions, indices }
		}))
	];
}
