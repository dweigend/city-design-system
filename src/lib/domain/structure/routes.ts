import { distance } from '../../core/geometry';
import { readMemberSection, type MemberGraph } from './graph';

type Neighbor = {
	joint: number;
	member: number;
	spanM: number;
	slope: number;
	area: number;
	riseM: number;
};

function adjacency(graph: MemberGraph, indexById: ReadonlyMap<string, number>) {
	const { joints, members } = graph;
	const neighbors: Neighbor[][] = joints.map(() => []);
	for (const [member, { from, to, section }] of members.entries()) {
		const a = indexById.get(from) as number;
		const b = indexById.get(to) as number;
		const pointA = joints[a].position;
		const pointB = joints[b].position;
		const riseM = pointA[2] - pointB[2];
		const spanM = distance(pointA, pointB);
		const slope = riseM / spanM;
		const { areaM2: area } = readMemberSection(graph, section);
		neighbors[a].push({ joint: b, member, spanM, slope, area, riseM });
		neighbors[b].push({ joint: a, member, spanM, slope: -slope, area, riseM: -riseM });
	}
	return neighbors;
}

type DirectedRoutes = Readonly<{
	directed: ReadonlyMap<number, { target: number }>;
	claimed: ReadonlySet<number>;
	members: ReadonlySet<number>;
}>;

function reachesJoint(outgoing: readonly (readonly number[])[], from: number, to: number) {
	const pending = [from];
	const seen = new Set(pending);
	while (pending.length) {
		const joint = pending.pop() as number;
		if (joint === to) return true;
		for (const next of outgoing[joint]) {
			if (seen.has(next)) continue;
			seen.add(next);
			pending.push(next);
		}
	}
	return false;
}

/** Tests return paths before the support walk removes ungrounded and cyclic routes. */
export function findTransferCycles(
	graph: MemberGraph,
	neighbors: readonly (readonly Neighbor[])[],
	{ directed, claimed, members }: DirectedRoutes
) {
	if (!directed.size) return [];
	const outgoing = neighbors.map((list, joint) => {
		const transfer = directed.get(joint);
		if (transfer) return [transfer.target];
		if (graph.joints[joint].support !== 'free' || claimed.has(joint)) return [];
		return list.flatMap(({ joint, member, riseM }) =>
			riseM >= 0 && !members.has(member) ? [joint] : []
		);
	});
	return [...directed].flatMap(([source, { target }]) =>
		reachesJoint(outgoing, target, source) ? [source] : []
	);
}

/** Reverse walks start at supports and cross directed edges one layer at a time. */
function supportDistance(
	graph: MemberGraph,
	neighbors: Neighbor[][],
	constraints?: DirectedRoutes
) {
	const hops = graph.joints.map(({ support }) => (support === 'free' ? Infinity : 0));
	const queue = hops.flatMap((distance, index) => (distance === 0 ? [index] : []));
	const layers = hops.slice();
	const incoming = Map.groupBy(constraints?.directed ?? [], ([, { target }]) => target);
	let start = 0;
	for (let layer = 0; start < queue.length; layer++) {
		for (let i = start; i < queue.length; i++) {
			const index = queue[i];
			for (const { joint, riseM, member } of neighbors[index]) {
				if (
					riseM > 0 ||
					hops[joint] !== Infinity ||
					constraints?.claimed.has(joint) ||
					constraints?.members.has(member)
				)
					continue;
				hops[joint] = hops[index] + 1;
				layers[joint] = layer;
				queue.push(joint);
			}
		}
		const end = queue.length;
		for (let i = start; i < end; i++) {
			for (const [source] of incoming.get(queue[i]) ?? []) {
				hops[source] = 0;
				layers[source] = layer + 1;
				queue.push(source);
			}
		}
		start = end;
	}
	return { hops, layers, reachable: queue };
}

function weighted(links: readonly Neighbor[]) {
	const weight = links.reduce((sum, link) => sum + link.area, 0);
	// Scale by the largest area only when summing the supplied sections overflows.
	const scale = Number.isFinite(weight)
		? 1
		: links.reduce((max, { area }) => Math.max(max, area), 0);
	const total = scale === 1 ? weight : links.reduce((sum, { area }) => sum + area / scale, 0);
	return links.map(({ joint, member, spanM, riseM, slope, area }) => ({
		joint,
		member,
		spanM,
		riseM,
		slope,
		area,
		scale,
		total,
		share: area / scale / total
	}));
}

/** Visits highest transfer layers first, then descending elevation and support distance. */
export function gravityRoutes(graph: MemberGraph, constraints?: DirectedRoutes) {
	const jointIndices = new Map(graph.joints.map(({ id }, index) => [id, index]));
	const neighbors = adjacency(graph, jointIndices);
	const { hops, layers, reachable } = supportDistance(graph, neighbors, constraints);
	const order = reachable.sort(
		(a, b) =>
			layers[b] - layers[a] ||
			graph.joints[b].position[2] - graph.joints[a].position[2] ||
			hops[b] - hops[a] ||
			a - b
	);
	const exits = neighbors.map((list, index) => {
		if (hops[index] === 0 || hops[index] === Infinity) return [];
		const available = constraints
			? list.filter(
					({ joint, member }) => layers[joint] <= layers[index] && !constraints.members.has(member)
				)
			: list;
		const lower = available.filter(({ riseM, joint }) => riseM > 0 && hops[joint] < Infinity);
		if (lower.length) return weighted(lower);
		return weighted(
			available.filter(
				({ riseM, joint }) =>
					riseM === 0 && (layers[joint] < layers[index] || hops[joint] < hops[index])
			)
		);
	});
	return { hops, order, exits, jointIndices, neighbors };
}
