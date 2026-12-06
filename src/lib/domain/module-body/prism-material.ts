import { defaults } from '../../../config/module-body';
import { measureOffsetDot, scaled, type Vec3 } from '../../core/geometry';
import { readLoopNormal } from '../address-space';
import { clipPolyhedron, type Plane } from '../city-volume';
import type { FaceLoops } from './physical-body';

export const cutGridM = defaults.cutGridM;
export const quantizeCut = (value: number) => Math.round(value / cutGridM);

export const readMaterialPlanes = (faces: FaceLoops): Plane[] =>
	faces.map((face) => ({ origin: face[0], normal: readLoopNormal(face) }));

const distances = (faces: FaceLoops, { origin, normal }: Plane) =>
	faces.flatMap((face) =>
		face.map((point) => quantizeCut(measureOffsetDot(normal, origin, point)))
	);

function splitMaterial(faces: FaceLoops, plane: Plane) {
	const offsets = distances(faces, plane);
	if (offsets.every((d) => d <= 0)) return { inside: faces, outside: [] };
	if (offsets.every((d) => d >= 0)) return { inside: [], outside: faces };
	const reverse = scaled(plane.normal, /* Exact arithmetic: negate a plane normal. */ -1);
	return {
		inside: clipPolyhedron(faces, plane),
		outside: clipPolyhedron(faces, { ...plane, normal: reverse })
	};
}

/** Disjoint interiors of the material outside the cutter, in cutter plane order. */
export function subtractPrism(faces: FaceLoops, planes: readonly Plane[]) {
	let remaining = faces;
	const pieces: FaceLoops[] = [];
	for (const plane of planes) {
		if (!remaining.length) break;
		const { inside, outside } = splitMaterial(remaining, plane);
		if (outside.length) pieces.push(outside);
		remaining = inside;
	}
	return pieces;
}

export function prismIntersects(faces: FaceLoops, planes: readonly Plane[]) {
	return planes.reduce((inside, plane) => splitMaterial(inside, plane).inside, faces).length > 0;
}

export function expandedPlanes(planes: readonly Plane[], margin: number) {
	return planes.map(({ origin, normal }) => ({
		normal,
		origin: origin.map((point, i) => point + normal[i] * margin) as unknown as Vec3
	}));
}
