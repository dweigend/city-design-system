import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { MovementNode } from '../../domain/movement-network';
import { planEdges } from '../../domain/terrain-grid';
import { readCityParcels, type CityGrid, type CitySite, type PublicCrossing } from '../city-site';
import { parcelClearance } from './parcel-clearance';
import { connectLane, drape } from './lane-links';
import { link, type CommittedBridgeDecks, type Link } from './links';
import { createCityBridge } from './bridge';

const groundId = (id: string) => 'ground/' + id;

export function groundSurvey(site: CitySite, layout: CityGrid) {
	const { grid, selectedCrossings } = layout;
	const holdings = readCityParcels(site, layout);
	const reserved = new Set(holdings.lanes.map(({ edgeId }) => edgeId));
	const edges = planEdges(grid).filter(({ id }) => reserved.has(id));
	const active = new Set<string>();
	for (const lane of holdings.lanes) for (const id of lane.nodeIds) active.add(id);
	for (const crossing of selectedCrossings)
		for (const { nodeId } of crossing.heads) active.add(nodeId);
	const nodes = new Map<string, MovementNode>(
		grid.vertices
			.filter(({ id }) => active.has(id))
			.map(({ id, position }) => [id, { id: groundId(id), position, level: 'ground' }])
	);
	const clear = parcelClearance(holdings.parcels);
	return { nodes, edges, clear, holdings };
}

export function groundLanes(
	site: CitySite,
	layout: CityGrid,
	publicCrossing?: PublicCrossing,
	committedBridges?: CommittedBridgeDecks
) {
	const { plan, selectedCrossings } = layout;
	const { nodes, clear, holdings } = groundSurvey(site, layout);
	const portalNodeIds = new Map<string, string>();
	const frontage = new Map<string, MovementNode>();
	const node = (id: string) => required(nodes.get(id), 'ground lane node');
	const portals = Map.groupBy(holdings.portals, ({ laneId }) => laneId);
	const frontageClear = (a: Vec2, b: Vec2) => clear.segment(a, b, holdings.linearToleranceM);
	const links: Link[] = [];
	for (const lane of holdings.lanes)
		connectLane(
			site,
			lane,
			node(lane.nodeIds[0]),
			node(lane.nodeIds[1]),
			portals.get(lane.id) ?? [],
			frontage,
			portalNodeIds,
			frontageClear,
			links
		);
	const points = new Map(plan.vertices.map(({ id, position }) => [id, position]));
	if (publicCrossing) appendPublicCrossing(publicCrossing, site, nodes, links);

	for (const {
		id,
		heads: [first, last],
		path,
		span
	} of selectedCrossings) {
		const from = node(first.nodeId);
		const to = node(last.nodeId);
		const committed = committedBridges?.get(id);
		if (committed) {
			links.push(link('bridge/' + id, 'bridge', from, to, committed.via, committed.supports));
			continue;
		}
		const via = span
			? []
			: path.nodeIds.slice(1, -1).map((id) => required(points.get(id), 'bridge node'));
		const bridge = createCityBridge(id, from, to, via, site);
		if (bridge) links.push(bridge);
	}
	return { nodes, frontage, portalNodeIds, links, clear };
}

function appendPublicCrossing(
	publicCrossing: PublicCrossing,
	site: CitySite,
	nodes: Map<string, MovementNode>,
	links: Link[]
) {
	const readNode = ({ id, position }: PublicCrossing['deck'][number]): MovementNode =>
		nodes.get(id) ?? { id: groundId(id), position, level: 'ground' };
	const [a, ...tail] = publicCrossing.deck;
	const b = required(tail.pop(), 'public bridge landing');
	const from = readNode(a);
	const to = readNode(b);
	const bridge = createCityBridge(
		publicCrossing.id,
		from,
		to,
		tail.map(({ position }) => position),
		site
	);
	if (!bridge) return;
	nodes.set(a.id, from);
	nodes.set(b.id, to);
	links.push(bridge);
	const approaches = new Set<string>();
	for (const route of publicCrossing.approaches) {
		const path = route.map((point) => {
			const node = readNode(point);
			nodes.set(point.id, node);
			return node;
		});
		for (const [i, to] of path.slice(1).entries()) {
			const from = path[i];
			const id = 'bridge-approach/' + JSON.stringify([from.id, to.id].sort());
			if (approaches.has(id)) continue;
			approaches.add(id);
			links.push(link(id, 'bridge-approach', from, to, drape(from.position, to.position, site)));
		}
	}
}
