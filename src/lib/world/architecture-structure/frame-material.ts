import { distance, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { squareSegment } from '../../core/mesh';
import { readMemberSection, type MemberGraph } from '../../domain/structure';
import type { StructureSite } from './systems';

/** Closed material of the selected physical lattice bars, in world meters.
 * The graph's fitted links and other internal load paths have no lattice section. */
export function readLatticeBarSolids(
	lattice: StructureSite['site']['lattice'],
	graph: MemberGraph
) {
	const edges = new Set(lattice.edges.map(({ id }) => id));
	const joints = new Map(graph.joints.map(({ id, position }) => [id, position]));
	return graph.members.flatMap(({ id, from, to, section }) => {
		if (!edges.has(id)) return [];
		const start = required(joints.get(from), 'frame joint');
		const end = required(joints.get(to), 'frame joint');
		if (distance(start, end) === 0) return [];
		const { positions, indices } = squareSegment(
			start,
			end,
			readMemberSection(graph, section).widthM
		);
		const stride = /* Exact arithmetic: XYZ coordinates and triangle indices. */ 3;
		const points = (index: number): Vec3 => {
			const vertex = index * stride;
			return [positions[vertex], positions[vertex + 1], positions[vertex + 2]];
		};
		const faces = Array.from({ length: indices.length / stride }, (_, triangle) =>
			indices.slice(triangle * stride, (triangle + 1) * stride).map(points)
		);
		return [faces];
	});
}
