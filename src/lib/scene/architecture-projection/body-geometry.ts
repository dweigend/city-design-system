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
import type { BodyModelGeometry, TaggedBodyFace } from '../../world/architecture-graph';
import type { Drawable, SurfaceAssignment } from '../surface';
import { moduleStudySurfaces } from './module-surfaces';

const surfaces = {
	span: { color: '--model-orange', finish: 'matte', preserveColor: true },
	support: { color: '--model-cork', finish: 'matte', preserveColor: true },
	module: { color: '--model-pink', finish: 'matte', preserveColor: true },
	guest: { color: '--model-yellow', finish: 'matte', preserveColor: true },
	pocket: { color: '--cobalt-900', finish: 'matte', preserveColor: true }
} as const satisfies SurfaceAssignment;

function triangulate({ outerM, holesM }: TaggedBodyFace) {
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

/** Projects the accepted boundary polygons directly, with no triangulation across pocket holes. */
export function projectBodyGeometry(
	geometry: BodyModelGeometry,
	foundations: readonly Part[]
): Drawable[] {
	const drawings = new Map<
		string,
		{ positions: number[]; indices: number[]; surface: Drawable['color'] }
	>();
	const stride = /* Exact arithmetic: XYZ components per vertex. */ 3;
	const slots: SurfaceAssignment = surfaces;
	for (const face of geometry.faces) {
		const id = encodeKey([face.parent, face.slot]);
		const look = slots[face.slot];
		if (!look) throw new RangeError(`Missing body surface slot ${face.slot}`);
		const mesh = drawings.get(id) ?? { positions: [], indices: [], surface: look.color };
		const offset = mesh.positions.length / stride;
		mesh.positions.push(...face.outerM.flat(), ...face.holesM.flatMap((hole) => hole.flat()));
		mesh.indices.push(
			...triangulate(face).flatMap((triangle) => triangle.map((index) => offset + index))
		);
		drawings.set(id, mesh);
	}
	return [
		...foundations.map(({ id, shape }) => ({ id, shape, ...moduleStudySurfaces.foundation })),
		...[...drawings].map(([id, { positions, indices, surface }]): Drawable => ({
			id,
			color: surface,
			finish: 'matte',
			preserveColor: true,
			shape: { kind: 'mesh', positions, indices }
		}))
	];
}
