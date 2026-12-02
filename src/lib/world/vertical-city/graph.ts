import { distance, type Vec3 } from '../../core/geometry';
import type { MovementLink, MovementNode } from '../../domain/movement-network';
import type { VerticalSpan } from './types';

/** A one-way utility link; terminals are addressed separately from the pedestrian network. */
export type ServiceEdge = Readonly<{
	id: string;
	role: 'water' | 'energy';
	from: string;
	to: string;
	centerline: readonly [Vec3, Vec3];
}>;

function interiorLength(a: Vec3, points: readonly Vec3[], b: Vec3) {
	const route = [a, ...points, b];
	return route.slice(1).reduce((sum, point, i) => sum + distance(route[i], point), 0);
}

export function connections(spans: readonly VerticalSpan[]) {
	const nodes: MovementNode[] = [];
	const edges: MovementLink<'interior' | 'skywalk'>[] = [];
	const services: ServiceEdge[] = [];
	for (const {
		id,
		role,
		centerline,
		ports: [a, b]
	} of spans) {
		if (role !== 'people') {
			services.push({ id, role, from: a.id, to: b.id, centerline });
			continue;
		}
		if (a.access.kind !== 'people' || b.access.kind !== 'people')
			throw new RangeError('Missing landing access');
		for (const port of [a, b]) {
			const position = port.object.frame.origin;
			if (port.access.kind !== 'people') continue;
			const { ground, via } = port.access;
			nodes.push({ id: port.id, level: port.datumIndex, position });
			edges.push({
				id: 'interior/' + port.id,
				kind: 'interior',
				nodeIds: [ground.id, port.id],
				via,
				cost: interiorLength(ground.position, via, position)
			});
		}
		edges.push({ id, kind: 'skywalk', nodeIds: [a.id, b.id], cost: distance(...centerline) });
	}
	return { nodes, edges, services };
}
