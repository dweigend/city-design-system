/** Module: Indexes a weighted movement graph for route queries. */
import { isFiniteVector, type Vec3 } from '../../core/geometry';
import { shortest } from './route';

import type { MovementEdge, MovementLink, MovementNetwork, MovementNode } from './types';
export type {
	/** A measured link with its complete centerline in meters. */
	MovementEdge,
	/** An undirected link with caller-defined kind and positive cost, oriented from its first end. */
	MovementLink,
	/** An indexed, undirected graph whose kinds carry caller-defined semantics. */
	MovementNetwork,
	/** IDs are nonempty, opaque, case-sensitive strings unique within a node or edge list. */
	MovementNode,
	/** A route in traversal order. */
	MovementRoute
} from './types';

function index<T extends { id: string }>(items: readonly T[]) {
	const byId = new Map<string, T>();
	for (const item of items) byId.set(item.id, item);
	if (byId.has('') || byId.size !== items.length) throw new RangeError('Invalid movement IDs');
	return byId;
}

function orderedLinks<K extends string>(links: readonly MovementLink<K>[]) {
	const ordered = [...links].sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
	let previous = '';
	for (const { id } of ordered) {
		if (id === previous) throw new RangeError('Invalid movement IDs');
		previous = id;
	}
	return ordered;
}

// Exact arithmetic: movement positions are XYZ triples.
function position(point: Vec3): Vec3 {
	if (!isFiniteVector(point, 3)) throw new RangeError('Invalid movement XYZ position');
	return Object.freeze<Vec3>([point[0], point[1], point[2]]);
}

function measure(points: readonly Vec3[]) {
	let lengthM = 0;
	for (let i = 1; i < points.length; i++) {
		const [x, y, z] = points[i];
		const [a, b, c] = points[i - 1];
		lengthM += Math.hypot(x - a, y - b, z - c);
	}
	return lengthM;
}

function readComponents<K extends string>(
	ids: Iterable<string>,
	adjacent: ReadonlyMap<string, readonly MovementEdge<K>[]>
) {
	const components = new Map<string, string>();
	for (const first of [...ids].sort()) {
		if (components.has(first)) continue;
		const pending = [first];
		components.set(first, first);
		for (const id of pending) {
			for (const edge of adjacent.get(id) ?? []) {
				for (const next of edge.nodeIds) {
					if (components.has(next)) continue;
					components.set(next, first);
					pending.push(next);
				}
			}
		}
	}
	return components;
}

/** Detaches and indexes a graph for repeated route queries. Link costs must be positive and
 * at most Number.MAX_VALUE divided by the node count, so every simple route cost is finite. */
export function createMovementNetwork<K extends string>(
	inputNodes: readonly MovementNode[],
	links: readonly MovementLink<K>[]
): MovementNetwork<K> {
	const nodes = Object.freeze(
		inputNodes.map((node) => {
			if (node.level !== 'ground' && !Number.isInteger(node.level))
				throw new RangeError('Movement levels must be integer addresses or ground');
			return Object.freeze({ ...node, position: position(node.position) });
		})
	);
	const byId = index(nodes);
	const maximumCost = Number.MAX_VALUE / Math.max(1, nodes.length);
	const adjacent = new Map<string, MovementEdge<K>[]>();
	const edges = Object.freeze(
		orderedLinks(links).map((link) => {
			const {
				id,
				nodeIds: [from, to]
			} = link;
			const a = byId.get(from);
			const b = byId.get(to);
			if (!a || !b || from === to || !(link.cost > 0 && link.cost <= maximumCost))
				throw new RangeError('Invalid movement link or unsupported cost ' + id);
			const via = Object.freeze(link.via?.map(position) ?? []);
			const points = Object.freeze([a.position, ...via, b.position]);
			const supports = link.supports?.map(({ base, top }) =>
				Object.freeze({ base: position(base), top: position(top) })
			);
			const lane =
				link.lane &&
				Object.freeze({
					...link.lane,
					hierarchy: Object.freeze([...link.lane.hierarchy])
				});
			const edge = Object.freeze({
				...link,
				...(lane ? { lane } : {}),
				via,
				...(supports ? { supports: Object.freeze(supports) } : {}),
				nodeIds: Object.freeze([from, to] as const),
				lengthM: measure(points),
				points
			});
			for (const node of edge.nodeIds) {
				const list = adjacent.get(node) ?? [];
				list.push(edge);
				adjacent.set(node, list);
			}
			return edge;
		})
	);
	return Object.freeze({
		nodes,
		edges,
		readNode: (id: string) => byId.get(id),
		readComponents: () => readComponents(byId.keys(), adjacent),
		readRoute: (from: string, to: string) =>
			byId.has(from) && byId.has(to) ? shortest(adjacent, from, to) : undefined
	});
}

/** Single-edge access objects and their configured widths. */
export {
	/** Schemas for editable single-edge clear widths in meters. */
	accessObjectParams,
	/** Thickness of the surveyed path slab and tread geometry in meters. */
	accessDeckThicknessM,
	/** Builds one supported stair with metric treads. */
	createStairObject,
	/** Rejects malformed XYZ points and bearings, and edges without an inclined run of positive horizontal length. */
	validateStairEdge,
	/** Builds one supported deck along its resolved edge, with an anchor at each end. */
	createWalkwayObject,
	/** Geometry required from a measured graph edge or a resolved plan edge. */
	type AccessEdge
} from './object';

/** External stair runs along a facade, with landings, plinth and rail. */
export {
	/** Builds one external run with treads, landings, stringers, an optional plinth and rail. */
	createExternalStairObject,
	/** Reads the footprints and vertical clearance envelopes of an external stair. */
	readExternalStairEnvelopes,
	/** Fits the risers and treads of one flight to its rise within a facade length. */
	readStairFlight,
	/** A centerline run whose level pieces are landings and inclined pieces flights. */
	type ExternalStairRun,
	/** Risers, tread and going of one fitted flight in meters. */
	type StairFlight,
	/** The open side of a run in its direction of travel. */
	type StairRailSide
} from './external-stair';

/** Reads level tread segments in travel order at their walking surface elevations. */
export { readStairTreads } from './stair';
