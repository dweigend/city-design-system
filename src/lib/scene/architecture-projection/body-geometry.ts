import earcut from 'earcut';
import {
	crossProduct,
	displacement,
	measureOffsetDot,
	readLoopAreaVector,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { createPackedMesh, type Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import type { TaggedBodyFace } from '../../world/architecture-graph';
import type { Drawable } from '../surface';
import { bodySurfaces } from './body-surfaces';

/** The material slot and boundary loops needed to project one face. */
export type BodyProjectionFace = Pick<TaggedBodyFace, 'parent' | 'slot' | 'outerM' | 'holesM'>;

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;
const xy = /* Exact arithmetic: UV components per projected vertex. */ 2;

function readVertexCount({ outerM, holesM }: BodyProjectionFace) {
	return holesM.reduce((count, hole) => count + hole.length, outerM.length);
}

function triangulate({ outerM, holesM }: BodyProjectionFace, uv: Float64Array) {
	const origin = outerM[0];
	const normal = unitVector(readLoopAreaVector(outerM));
	const u = unitVector(displacement(origin, outerM[1]));
	const v = crossProduct(normal, u);
	let offset = 0;
	function append(loop: readonly Vec3[]) {
		const start = offset;
		for (const point of loop) {
			uv[offset++] = measureOffsetDot(u, origin, point);
			uv[offset++] = measureOffsetDot(v, origin, point);
		}
		// ShapeUtils removed coincident projected closing points before passing loops to Earcut.
		if (loop.length > xy && uv[start] === uv[offset - xy] && uv[start + 1] === uv[offset - 1])
			offset -= xy;
	}
	append(outerM);
	const holes: number[] = [];
	for (const hole of holesM) {
		holes.push(offset / xy);
		append(hole);
	}
	return earcut(
		uv.subarray(/* Exact arithmetic: the active UV arena starts at zero. */ 0, offset),
		holes
	);
}

type SurfaceFaces = { faces: BodyProjectionFace[]; vertexCount: number };

function projectFaces(id: string, slot: BodyProjectionFace['slot'], group: SurfaceFaces): Drawable {
	const positions = new Float64Array(group.vertexCount * xyz);
	const triangles: number[][] = [];
	let next = 0;
	let uv = new Float64Array();
	let indexCount = 0;
	function append(loop: readonly Vec3[]) {
		for (const point of loop) {
			positions.set(point, next);
			next += xyz;
		}
	}
	for (const face of group.faces) {
		const count = readVertexCount(face) * xy;
		if (uv.length < count) uv = new Float64Array(count);
		const indices = triangulate(face, uv);
		triangles.push(indices);
		indexCount += indices.length;
		append(face.outerM);
		for (const hole of face.holesM) append(hole);
	}
	const indices = new Uint32Array(indexCount);
	let offset = 0;
	let vertex = 0;
	for (const [i, face] of group.faces.entries()) {
		for (const index of triangles[i]) indices[offset++] = vertex + index;
		vertex += readVertexCount(face);
	}
	return { id, ...bodySurfaces[slot], shape: createPackedMesh({ positions, indices }) };
}

/** Projects the accepted boundary polygons directly, with no triangulation across pocket holes. */
export function projectBodyGeometry(
	{ faces }: { readonly faces: readonly BodyProjectionFace[] },
	foundations: readonly Part[]
): Drawable[] {
	const drawings = new Map<string, SurfaceFaces>();
	for (const face of faces) {
		if (!Object.hasOwn(bodySurfaces, face.slot))
			throw new RangeError(`Missing body surface slot ${face.slot}`);
		const id = encodeKey([face.parent, face.slot]);
		const group = drawings.get(id);
		const vertexCount = readVertexCount(face);
		if (group) {
			group.faces.push(face);
			group.vertexCount += vertexCount;
		} else drawings.set(id, { vertexCount, faces: [face] });
	}
	return [
		...foundations.map(({ id, shape }) => ({ id, shape, ...bodySurfaces.foundation })),
		...[...drawings].map(([id, group]) =>
			projectFaces(
				id,
				group.faces[/* Exact arithmetic: every group holds its first face. */ 0].slot,
				group
			)
		)
	];
}
