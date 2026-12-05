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
import type { Drawable, Surface, SurfaceAssignment } from '../surface';
import { moduleStudySurfaces } from './module-surfaces';

const surfaces = {
	span: { color: '--model-orange', finish: 'matte', preserveColor: true },
	// A support reads as one built pier with its footing, in the footing's material (#267).
	support: moduleStudySurfaces.foundation,
	module: { color: '--model-pink', finish: 'matte', preserveColor: true },
	guest: { color: '--model-yellow', finish: 'matte', preserveColor: true },
	pocket: { color: '--cobalt-900', finish: 'matte', preserveColor: true },
	shell: {
		color: '--model-acrylic',
		finish: 'glass',
		opacity: '--alpha-acrylic',
		preserveColor: true
	},
	coping: { color: '--model-acrylic', finish: 'matte', preserveColor: true },
	collar: { color: '--model-acrylic', finish: 'matte', preserveColor: true }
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
	const drawings = new Map<string, { positions: number[]; indices: number[]; look: Surface }>();
	const stride = /* Exact arithmetic: XYZ components per vertex. */ 3;
	const slots: SurfaceAssignment = surfaces;
	for (const face of geometry.faces) {
		const id = encodeKey([face.parent, face.slot]);
		const look = slots[face.slot];
		if (!look) throw new RangeError(`Missing body surface slot ${face.slot}`);
		const mesh = drawings.get(id) ?? { positions: [], indices: [], look };
		const offset = mesh.positions.length / stride;
		mesh.positions.push(...face.outerM.flat(), ...face.holesM.flatMap((hole) => hole.flat()));
		mesh.indices.push(
			...triangulate(face).flatMap((triangle) => triangle.map((index) => offset + index))
		);
		drawings.set(id, mesh);
	}
	return [
		...foundations.map(({ id, shape }) => ({ id, shape, ...moduleStudySurfaces.foundation })),
		...[...drawings].map(([id, { positions, indices, look }]): Drawable => ({
			id,
			...look,
			shape: { kind: 'mesh', positions, indices }
		}))
	];
}
