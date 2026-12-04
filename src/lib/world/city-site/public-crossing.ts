import type { Vec2, Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { planEdgeGraph, type TerrainGrid } from '../../domain/terrain-grid';
import type { CityCrossing } from './crossings';
import { citySiteConfig as config } from '../../../config/city-site';

type PlanPoint = Readonly<{ id: string; position: Vec3 }>;

/** A selected public crossing with its addressed deck trace and dry approach lanes. */
export type PublicCrossing = Readonly<{
	id: string;
	deck: readonly PlanPoint[];
	approaches: readonly (readonly PlanPoint[])[];
}>;

export function surveyPublicCrossing(
	candidates: TerrainGrid,
	plan: TerrainGrid,
	crossings: readonly CityCrossing[],
	built: ReadonlySet<string>,
	laneNodes: ReadonlySet<string>,
	inWindow: (point: Vec2) => boolean
): PublicCrossing | undefined {
	const land = new Map(candidates.vertices.map(({ id, position }) => [id, { id, position }]));
	const wet = new Map(plan.vertices.map(({ id, position }) => [id, { id, position }]));
	const graph = planEdgeGraph(
		candidates,
		({ cellIds, nodeIds }) =>
			cellIds.every((id) => !built.has(id)) && nodeIds.every((id) => inWindow(graphPoint(id)))
	);
	function graphPoint(id: string): Vec2 {
		const [x, y] = required(land.get(id), 'dry approach node').position;
		return [x, y];
	}
	function approach(head: string) {
		if (laneNodes.has(head))
			return {
				nodeIds: [head],
				lengthM: /* Exact arithmetic: a lane at the landing needs no approach. */ 0
			};
		return graph.pathsFrom(head, (id) => laneNodes.has(id), config.publicBridgeApproachM).next()
			.value;
	}
	const point = (id: string) => required(land.get(id), 'bridge bank node');
	let best: PublicCrossing | undefined;
	let bestScore = Infinity;
	for (const {
		id,
		path,
		span,
		heads: [first, last]
	} of crossings) {
		const trace = span?.nodeIds ?? path.nodeIds;
		const deck = trace.map((node) =>
			node === first.nodeId || node === last.nodeId
				? point(node)
				: required(wet.get(node), 'bridge deck node')
		);
		if (!deck.every(({ position: [x, y] }) => inWindow([x, y]))) continue;
		const approaches = [approach(first.nodeId), approach(last.nodeId)].filter(
			(route) => route !== undefined
		);
		if (!approaches.length) continue;
		const score =
			(span?.lengthM ?? path.lengthM) + Math.min(...approaches.map(({ lengthM }) => lengthM));
		if (score >= bestScore) continue;
		best = { id, deck, approaches: approaches.map(({ nodeIds }) => nodeIds.map(point)) };
		bestScore = score;
	}
	return best;
}
