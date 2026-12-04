import {
	crossProduct,
	displacement,
	dotProduct,
	readDyadicIntegers,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import type { AddressSpace, CellRef, FacePatch } from './types';

const litersPerCubicMeter = /* Exact arithmetic: one cubic meter is 1000 liters. */ 1000n;
const tetrahedronDivisor =
	/* Exact arithmetic: a tetrahedron has one sixth of the parallelepiped's volume. */ 6n;
const dimensions = /* Exact arithmetic: three coordinate components per vertex. */ 3;
const maxSafeLiters = BigInt(Number.MAX_SAFE_INTEGER);

type ExactPoint = readonly [bigint, bigint, bigint];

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

function readExactPositions(faces: readonly FacePatch[]) {
	const positions = new Map<string, Vec3>();
	for (const { vertices, loop } of faces)
		for (const [i, id] of vertices.entries()) positions.set(id, loop[i]);
	const { integers, exponent } = readDyadicIntegers([...positions.values()].flat());
	const [ox, oy, oz] = integers;
	const local = new Map(
		[...positions.keys()].map((id, i) => {
			const [x, y, z] = integers.slice(i * dimensions, (i + 1) * dimensions);
			const point: ExactPoint = [x - ox, y - oy, z - oz];
			return [id, point] as const;
		})
	);
	return { local, exponent: exponent * dimensions };
}

function determinant([ax, ay, az]: ExactPoint, [bx, by, bz]: ExactPoint, [cx, cy, cz]: ExactPoint) {
	return ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
}

function readRoundedLiters(faces: readonly FacePatch[]): bigint {
	const { local, exponent } = readExactPositions(faces);
	const position = (id: string) => required(local.get(id), 'known face joint');
	let total = 0n;
	for (const { triangles } of faces)
		for (const [a, b, c] of triangles) total += determinant(position(a), position(b), position(c));
	if (total < 0n) return total;

	// The determinant has three coordinate factors. Shift its shared scale into the ratio.
	const numerator = (total * litersPerCubicMeter) << BigInt(Math.max(0, exponent));
	const denominator = tetrahedronDivisor << BigInt(Math.max(0, -exponent));
	// The denominator is even, so adding its exact half rounds ties up.
	return (numerator + (denominator >> 1n)) / denominator;
}

export function readCellVolume(space: AddressSpace, cellId: CellRef): number | undefined {
	if (!space.cell(cellId)) return undefined;
	const liters = readRoundedLiters(space.boundary(cellId));
	if (liters < 0n || liters > maxSafeLiters)
		throw new RangeError(`Volume of cell ${cellId} is outside the non-negative safe liter range`);
	return Number(liters);
}
