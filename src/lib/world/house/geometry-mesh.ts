import earcut from 'earcut';
import {
	crossProduct,
	displacement,
	measureOffsetDot,
	readLoopAreaVector,
	unitVector,
	type Vec3
} from '../../core/geometry';
import { createPackedMesh } from '../../core/object';

type Face = Readonly<{ outerM: readonly Vec3[]; holesM?: readonly (readonly Vec3[])[] }>;

const xyz = /* Exact arithmetic: XYZ components per vertex. */ 3;

function openLoop(loop: readonly Vec3[]) {
	const first = loop[0];
	const last = loop.at(-1);
	return last && first?.every((value, axis) => value === last[axis]) ? loop.slice(0, -1) : loop;
}

/** Packs each polygon in its own outward-oriented plane, retaining any holes in the face. */
export function meshHouseFaces(faces: readonly Face[]) {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const { outerM, holesM = [] } of faces) {
		const outer = openLoop(outerM);
		if (outer.length < 3) continue;
		const area = readLoopAreaVector(outer);
		if (area.every((value) => value === 0)) continue;
		const origin = outer[0];
		const normal = unitVector(area);
		const edge = outer.find((point) => point.some((value, axis) => value !== origin[axis]));
		if (!edge) continue;
		const u = unitVector(displacement(origin, edge));
		const v = crossProduct(normal, u);

		const points = [...outer];
		const holes: number[] = [];
		for (const loop of holesM) {
			const hole = openLoop(loop);
			if (hole.length < 3) continue;
			holes.push(points.length);
			for (const point of hole) points.push(point);
		}
		const uv = points.flatMap((point) => [
			measureOffsetDot(u, origin, point),
			measureOffsetDot(v, origin, point)
		]);
		const triangles = earcut(uv, holes);
		if (!triangles.length) continue;
		const start = positions.length / xyz;
		for (const point of points) positions.push(...point);
		for (const index of triangles) indices.push(start + index);
	}
	if (!indices.length) return undefined;
	return createPackedMesh({
		positions: Float64Array.from(positions),
		indices: Uint32Array.from(indices)
	});
}
