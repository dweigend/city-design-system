import { crossProduct, displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { AddressSpace, CellRef, FacePatch } from './types';

const litersPerCubicMeter = /* Exact arithmetic: one cubic meter is 1000 liters. */ 1000;
const tetrahedronDivisor = /* Exact arithmetic: a tetrahedron has one sixth of the parallelepiped's volume. */ 6;

/** Sums the signed determinants from a vertex-local origin, giving six times the volume. */
export function sumVolumeDeterminants(
	faces: readonly Pick<FacePatch, 'loop' | 'triangles'>[],
	position: (id: string) => Vec3
): number {
	const origin = faces[0].loop[0];
	const relative = (id: string) => displacement(origin, position(id));
	let determinantSum = 0;
	for (const { triangles } of faces)
		for (const [a, b, c] of triangles)
			determinantSum += dotProduct(relative(a), crossProduct(relative(b), relative(c)));
	return determinantSum;
}

export function readCellVolume(space: AddressSpace, cellId: CellRef): number | undefined {
	if (!space.cell(cellId)) return undefined;
	const faces = space.boundary(cellId);
	const positions = new Map<string, Vec3>();
	for (const { vertices, loop } of faces)
		for (const [i, id] of vertices.entries()) positions.set(id, loop[i]);
	const determinantSum = sumVolumeDeterminants(faces, (id) =>
		required(positions.get(id), 'known face joint')
	);
	const liters = Math.round((determinantSum / tetrahedronDivisor) * litersPerCubicMeter);
	if (!Number.isSafeInteger(liters) || determinantSum < 0)
		throw new RangeError(`Volume of cell ${cellId} is outside the non-negative safe liter range`);
	return liters;
}
