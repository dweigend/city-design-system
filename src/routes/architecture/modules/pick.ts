import { crossProduct, displacement, dotProduct, type Vec3 } from '../../../lib/core/geometry';
import type { CellRef } from '../../../lib/domain/address-space';
import type { BodyPatch, ModuleBody } from '../../../lib/domain/module-body';

type Ray = Readonly<{ origin: Vec3; direction: Vec3 }>;

/** Distance along the ray to a triangle, or Infinity for a miss (Möller–Trumbore). */
function triangleDistance({ origin, direction }: Ray, a: Vec3, b: Vec3, c: Vec3) {
	const ab = displacement(a, b);
	const ac = displacement(a, c);
	const p = crossProduct(direction, ac);
	const det = dotProduct(ab, p);
	if (det === 0) return Infinity;
	const s = displacement(a, origin);
	const u = dotProduct(s, p) / det;
	if (u < 0 || u > 1) return Infinity;
	const q = crossProduct(s, ab);
	const v = dotProduct(direction, q) / det;
	if (v < 0 || u + v > 1) return Infinity;
	const t = dotProduct(ac, q) / det;
	return t > 0 ? t : Infinity;
}

/** What a click hits: a face of a module body, with its cell and port socket, or an empty cell
 * offered for growth. */
export type StudyHit =
	| Readonly<{ kind: 'module'; module: string; cell: CellRef; socket: string }>
	| Readonly<{ kind: 'growth'; cell: CellRef }>;

/** The nearest body face or growth cell along a camera ray, tested on the displayed faces. */
export function pickStudy(
	ray: Ray,
	bodies: readonly ModuleBody[],
	growth: readonly (readonly BodyPatch[])[],
	portsOnly = false
): StudyHit | undefined {
	let nearest = Infinity;
	let hit: StudyHit | undefined;
	const test = (patch: BodyPatch, found: () => StudyHit | undefined) => {
		const distance = Math.min(
			...patch.triangles.map(([a, b, c]) =>
				triangleDistance(
					ray,
					patch.inset[patch.vertices.indexOf(a)],
					patch.inset[patch.vertices.indexOf(b)],
					patch.inset[patch.vertices.indexOf(c)]
				)
			)
		);
		if (distance < nearest) {
			nearest = distance;
			hit = found();
		}
	};
	for (const body of bodies)
		for (const patch of body.patches)
			test(patch, () => {
				if (portsOnly && !body.ports.some(({ socket }) => socket === patch.id)) return undefined;
				return { kind: 'module', module: body.id, cell: patch.cell, socket: patch.id };
			});
	for (const patches of growth)
		for (const patch of patches) test(patch, () => ({ kind: 'growth', cell: patch.cell }));
	return hit;
}
