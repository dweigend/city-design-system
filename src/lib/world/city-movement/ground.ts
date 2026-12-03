import type { Vec2, Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { ParcelPlan } from '../../domain/parcels';
import type { MovementNode } from '../../domain/movement-network';
import { planEdges } from '../../domain/terrain-grid';
import { readCityParcels, type CityGrid, type CitySite, type PublicCrossing } from '../city-site';
import { parcelClearance } from './parcel-clearance';
import { connectLane, drape } from './lane-links';
import { link, type CommittedBridgeDecks, type Link } from './links';
import { createCityBridge } from './bridge';
import { createLaneCache, type CityMovementBounds, type LaneCache } from './lane-cache';

const groundId = (id: string) => 'ground/' + id;

export type CityMovementHoldings = Pick<
	ParcelPlan,
	'lanes' | 'portals' | 'parcels' | 'linearToleranceM'
>;

export function groundSurvey(
	site: CitySite,
	layout: CityGrid,
	holdings: CityMovementHoldings = readCityParcels(site, layout)
) {
	const { grid } = layout;
	const reserved = new Set(holdings.lanes.map(({ edgeId }) => edgeId));
	const edges = planEdges(grid).filter(({ id }) => reserved.has(id));
	return {
		nodes: groundNodes(layout, holdings.lanes),
		edges,
		clear: parcelClearance(holdings.parcels)
	};
}

function groundNodes(layout: CityGrid, lanes: ParcelPlan['lanes']) {
	const active = new Set<string>();
	for (const lane of lanes) for (const id of lane.nodeIds) active.add(id);
	for (const crossing of layout.selectedCrossings)
		for (const { nodeId } of crossing.heads) active.add(nodeId);
	const nodes = new Map<string, MovementNode>();
	for (const { id, position } of layout.grid.vertices)
		if (active.has(id)) nodes.set(id, { id: groundId(id), position, level: 'ground' });
	return nodes;
}

type SurveyedBridge = Readonly<{
	from: MovementNode;
	to: MovementNode;
	via: readonly Vec3[];
	link: Link | undefined;
}>;

export type SurveyedBridges = ReadonlyMap<string, SurveyedBridge>;

function samePosition(a: Vec3, b: Vec3) {
	return a === b || a.every((coordinate, i) => Object.is(coordinate, b[i]));
}

function surveyBridge(
	site: CitySite,
	id: string,
	from: MovementNode,
	to: MovementNode,
	via: readonly Vec3[],
	previous: SurveyedBridge | undefined
): SurveyedBridge {
	if (
		previous &&
		from.id === previous.from.id &&
		to.id === previous.to.id &&
		samePosition(from.position, previous.from.position) &&
		samePosition(to.position, previous.to.position) &&
		via.length === previous.via.length &&
		via.every((point, i) => samePosition(point, previous.via[i]))
	)
		return previous;
	return { from, to, via, link: createCityBridge(id, from, to, via, site) };
}

export type GroundCacheOptions = Readonly<{
	revisionKey: string | undefined;
	previous?: LaneCache;
	terrainBounds?: readonly CityMovementBounds[];
	bridges?: SurveyedBridges;
}>;

export function groundLanes(
	site: CitySite,
	layout: CityGrid,
	publicCrossing?: PublicCrossing,
	committedBridges?: CommittedBridgeDecks,
	holdings: CityMovementHoldings = readCityParcels(site, layout),
	cacheOptions?: GroundCacheOptions
) {
	const nodes = groundNodes(layout, holdings.lanes);
	const clear = parcelClearance(holdings.parcels);
	const cache =
		cacheOptions &&
		createLaneCache(
			site,
			holdings.parcels,
			holdings.linearToleranceM,
			cacheOptions.revisionKey,
			cacheOptions.previous,
			cacheOptions.terrainBounds
		);
	const portalNodeIds = new Map<string, string>();
	const frontage = new Map<string, MovementNode>();
	const node = (id: string) => required(nodes.get(id), 'ground lane node');
	const portals = Map.groupBy(holdings.portals, ({ laneId }) => laneId);
	const frontageClear = (a: Vec2, b: Vec2) => clear.segment(a, b, holdings.linearToleranceM);
	const links: Link[] = [];
	const output = { nodes: frontage, portalNodeIds, links };
	const noPortals: ParcelPlan['portals'] = [];
	for (const lane of holdings.lanes) {
		const from = node(lane.nodeIds[0]);
		const to = node(lane.nodeIds[1]);
		const lanePortals = portals.get(lane.id) ?? noPortals;
		if (cache) cache.addLane({ lane, from, to, portals: lanePortals }, frontageClear, output);
		else
			connectLane(
				site,
				lane,
				from,
				to,
				lanePortals,
				frontage,
				portalNodeIds,
				frontageClear,
				links,
				holdings.linearToleranceM
			);
	}
	if (publicCrossing) appendPublicCrossing(publicCrossing, site, nodes, links);
	const bridges = appendSelectedCrossings(
		site,
		layout,
		node,
		links,
		committedBridges,
		cacheOptions
	);
	return { nodes, frontage, portalNodeIds, links, clear, cache, bridges };
}

function appendSelectedCrossings(
	site: CitySite,
	{ plan, selectedCrossings }: CityGrid,
	node: (id: string) => MovementNode,
	links: Link[],
	committedBridges?: CommittedBridgeDecks,
	cacheOptions?: GroundCacheOptions
) {
	let points: Map<string, Vec3> | undefined;
	const bridges = cacheOptions && new Map<string, SurveyedBridge>();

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
			: path.nodeIds.slice(1, -1).map((id) => {
					points ??= new Map(plan.vertices.map(({ id, position }) => [id, position]));
					return required(points.get(id), 'bridge node');
				});
		const previous = cacheOptions?.bridges?.get(id);
		const surveyed = surveyBridge(site, id, from, to, via, previous);
		bridges?.set(id, surveyed);
		if (surveyed.link) links.push(surveyed.link);
	}
	return bridges;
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
