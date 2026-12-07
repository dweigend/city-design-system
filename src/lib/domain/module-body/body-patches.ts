import { crossProduct, dotProduct, sum, type Vec3 } from '../../core/geometry';
import { defaults } from '../../../config/module-body';
import type { CellRef } from '../address-space';
import type { BodyPatch } from './body-patch';
import type { ModuleSite } from './site';

const moduleInsetM = defaults.moduleInsetM;
const dimensions = /* Exact arithmetic: matrix axes in three dimensions. */ [0, 1, 2] as const;

/** Distinct directions among unit normals, by `normalMergeCosine`. */
export function distinct(normals: readonly Vec3[]) {
	const kept: Vec3[] = [];
	for (const normal of normals)
		if (!kept.some((other) => dotProduct(other, normal) >= defaults.normalMergeCosine))
			kept.push(normal);
	return kept;
}

/** Solves Σ n nᵀ d = −inset Σ n for the corner shift d, so every face meeting at the corner
 * moves inward by the inset. Damped where fewer than three directions meet. */
export function cornerShift(
	normals: readonly Vec3[],
	inset: (normal: Vec3) => number = () => moduleInsetM
): Vec3 {
	const a = dimensions.map((row) =>
		dimensions.map(
			(column) =>
				normals.reduce((total, n) => total + n[row] * n[column], 0) +
				(row === column ? defaults.insetRegularization : 0)
		)
	);
	const b = dimensions.map((row) => normals.reduce((total, n) => total - inset(n) * n[row], 0));
	const det = ([r0, r1, r2]: number[][]) =>
		dotProduct([r0[0], r0[1], r0[2]], crossProduct([r1[0], r1[1], r1[2]], [r2[0], r2[1], r2[2]]));
	const whole = det(a);
	const column = (index: number) =>
		det(a.map((row, r) => row.map((value, c) => (c === index ? b[r] : value))));
	const [x, y, z] = dimensions.map((axis) => column(axis) / whole);
	return [x, y, z];
}

/** The outer faces of a set of cells, each inset by `moduleInsetM` along the normals of all
 * outer faces meeting at its corners. */
export function readBodyPatches(site: ModuleSite, cells: readonly CellRef[]): BodyPatch[] {
	const inside = new Set(cells);
	const outer = cells.flatMap((cell) =>
		site.space
			.boundary(cell)
			.filter(({ across }) => across === null || !inside.has(across))
			.map((patch) => ({ ...patch, cell }))
	);
	const normals = new Map<string, Vec3[]>();
	for (const { vertices, normal } of outer)
		for (const vertex of vertices) normals.set(vertex, [...(normals.get(vertex) ?? []), normal]);
	const shifts = new Map(
		[...normals].map(([key, found]) => [key, cornerShift(distinct(found))] as const)
	);
	return outer.map((patch) => ({
		...patch,
		inset: patch.loop.map((point, i) => sum(point, shifts.get(patch.vertices[i]) as Vec3))
	}));
}
