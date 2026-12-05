import { externalStair } from '../../../config/architecture-growth';
import {
	bounds,
	crossProduct,
	displacement,
	dotProduct,
	length,
	type Vec3
} from '../../core/geometry';
import { required } from '../../core/invariant';
import { readExternalStairEnvelopes, type ExternalStairRun } from '../../domain/movement-network';
import type { StructureSite } from '../architecture-structure';

const tolerance = externalStair.stairToleranceM;

type Shell = Readonly<{
	points: readonly Vec3[];
	normals: readonly Vec3[];
	edges: readonly Vec3[];
}>;

function readShell(faces: readonly (readonly Vec3[])[], normals?: readonly Vec3[]): Shell {
	return {
		points: faces.flat(),
		normals:
			normals ?? faces.map(([a, b, c]) => crossProduct(displacement(a, b), displacement(a, c))),
		edges: faces.flatMap((face) =>
			face.map((point, i) => displacement(point, face[(i + 1) % face.length]))
		)
	};
}

function isSeparated(a: Shell, b: Shell, axis: Vec3) {
	const magnitude = length(axis);
	if (magnitude <= tolerance) return false;
	const left = a.points.map((point) => dotProduct(point, axis));
	const right = b.points.map((point) => dotProduct(point, axis));
	const contact = tolerance * magnitude;
	return (
		Math.max(...left) <= Math.min(...right) + contact ||
		Math.max(...right) <= Math.min(...left) + contact
	);
}

/** Tests the stair envelope and the occupied cell along face normals and crossed edge axes.
 * Mere contact is allowed. A concave cell is treated conservatively by its outer projections. */
function overlaps(a: Shell, b: Shell) {
	return !(
		a.normals.some((axis) => isSeparated(a, b, axis)) ||
		b.normals.some((axis) => isSeparated(a, b, axis)) ||
		a.edges.some((edge) => b.edges.some((other) => isSeparated(a, b, crossProduct(edge, other))))
	);
}

/** Reads the occupied address of the first obstruction. Explicit bodies contribute their
 * resolved convex shell. Legacy bodies retain the original cell clearance. */
export function readStairObstruction(
	{ site, occupancy, bodies }: StructureSite,
	run: ExternalStairRun
) {
	const sections = readExternalStairEnvelopes(run).map((faces) => {
		const shell = readShell(faces);
		return { shell, extent: required(bounds(shell.points), 'stair envelope') };
	});
	const explicit = new Map(
		bodies.flatMap((body) => (body.placement ? [[body.id, body] as const] : []))
	);
	const checked = new Set<string>();
	for (const [cell, owner] of occupancy) {
		const body = explicit.get(owner);
		if (body && checked.has(owner)) continue;
		if (body) checked.add(owner);
		const faces = body?.patches ?? site.space.boundary(cell);
		const loops = body ? body.patches.map(({ inset }) => inset) : faces.map(({ loop }) => loop);
		const extent = bounds(loops.flat());
		if (!extent) continue;
		const candidates = sections.filter(({ extent: { min, max } }) =>
			min.every(
				(value, i) => value < extent.max[i] - tolerance && max[i] > extent.min[i] + tolerance
			)
		);
		if (!candidates.length) continue;
		const shell = readShell(
			loops,
			faces.map(({ normal }) => normal)
		);
		if (candidates.some((section) => overlaps(section.shell, shell))) return cell;
	}
	return undefined;
}
