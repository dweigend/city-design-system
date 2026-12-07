import earcut from 'earcut';
import {
	crossProduct,
	displacement,
	dotProduct,
	unitVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readLoopCenter, readLoopNormal } from '../address-space';
import type { BodyPatch } from './body';

export function faceCoordinates(ring: readonly Vec3[], normal = readLoopNormal(ring)) {
	const origin = ring[0];
	const u = unitVector(displacement(origin, ring[1]));
	const v = crossProduct(normal, u);
	return (point: Vec3): Vec2 => {
		const offset = displacement(origin, point);
		return [dotProduct(offset, u), dotProduct(offset, v)];
	};
}

export function physicalPatch(
	id: string,
	inset: readonly Vec3[],
	holes: BodyPatch['holes'] = [],
	source?: BodyPatch
): BodyPatch {
	const normal = readLoopNormal(inset);
	const project = faceCoordinates(inset, normal);
	const points = [inset, ...holes].flat();
	let cursor = inset.length;
	const offsets = holes.map((ring) => {
		const offset = cursor;
		cursor += ring.length;
		return offset;
	});
	const indices = earcut(points.flatMap(project), offsets);
	const trianglesM: [Vec3, Vec3, Vec3][] = [];
	const stride = /* Exact arithmetic: three vertices per triangle. */ 3;
	const last = /* Exact arithmetic: index of third vertex. */ 2;
	for (let i = 0; i < indices.length; i += stride)
		trianglesM.push([points[indices[i]], points[indices[i + 1]], points[indices[i + last]]]);
	return {
		id,
		inset,
		holes,
		normal,
		trianglesM,
		loop: source?.loop ?? inset,
		cell: source?.cell ?? null,
		across: source?.across ?? null,
		dockable: true,
		vertices: inset.map((_, i) => encodeKey([id, String(i)])),
		triangles: []
	};
}

/** Extrudes or joins congruent ordered rings, orienting each face away from the centroid. */
export function joinedRingFaces(a: readonly Vec3[], b: readonly Vec3[]) {
	const center = readLoopCenter([...a, ...b]);
	return [
		a,
		b,
		...a.map((point, i) => {
			const next = (i + 1) % a.length;
			return [point, a[next], b[next], b[i]];
		})
	].map((face) =>
		dotProduct(readLoopNormal(face), displacement(face[0], center)) > 0 ? face.toReversed() : face
	);
}
