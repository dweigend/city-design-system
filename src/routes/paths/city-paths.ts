import type { MovementNetwork, MovementRoute } from '../../lib/domain/movement-network';
import { readDisplayPresentation } from '../../lib/scene/focus';
import type { CityMovementKind } from '../../lib/world/city-movement';
import {
	pathsFocusPreset,
	pathsPresentation,
	projectMovement,
	projectMovementRoute,
	projectTransitLine,
	type MovementDrawing,
	type PathsFocusChoice
} from '../../lib/scene/paths-projection';
import { readCitySkywalks } from '../../lib/world/vertical-city';
import type { View } from '../../lib/scene/stage';
import type { BaseCity } from '../_base-city/base-city';
import { readBaseCityNetwork } from '../_base-city/network';

/** How each surveyed link is drawn: lanes lie in the ground plan, the rest is built. */
const drawing: Record<CityMovementKind, MovementDrawing> = {
	lane: 'ground',
	bridge: 'bridge',
	'bridge-approach': 'trace',
	stair: 'stairs',
	'station-dock': 'deck'
};

const routeDrawing = { ...drawing, interior: 'interior', skywalk: 'deck' } as const;

const cheaper = <K extends string>(
	a: MovementRoute<K> | undefined,
	b: MovementRoute<K> | undefined
) => (b && (!a || b.cost < a.cost) ? b : a);
const longer = <K extends string>(
	a: MovementRoute<K> | undefined,
	b: MovementRoute<K> | undefined
) => (b && (!a || b.cost > a.cost) ? b : a);

/** The longest shortest walk from a house door to its nearest platform: the house the station
 * serves worst shows most of the network. Equal walks keep the first house. */
export function stationWalk<K extends string>(
	network: MovementNetwork<K>,
	doors: readonly string[],
	platforms: readonly string[]
) {
	type Walk = MovementRoute<K> | undefined;
	const stops = platforms.filter((id) => network.readNode(id));
	const nearest = (door: string) =>
		stops.map((platform) => network.readRoute(door, platform)).reduce<Walk>(cheaper, undefined);
	return doors.map(nearest).reduce<Walk>(longer, undefined);
}

function readStationAccess(
	base: BaseCity,
	{ movement, portalNodeIds }: ReturnType<typeof readCitySkywalks>,
	rail: ReturnType<typeof readBaseCityNetwork>['rail']
) {
	const doors = base.houses.flatMap(({ portalId }) => portalNodeIds.get(portalId) ?? []);
	const stops = (rail?.stations ?? []).map(({ id }) => 'station/' + id);
	const route = stationWalk(movement, doors, stops);
	const highlight = route
		? projectMovementRoute(movement, route, routeDrawing, base.terrain).drawables
		: [];
	return { route, highlight };
}

/**
 * Builds the movement layer and finds the longest walk from a house door to its nearest station.
 * Coordinates are world meters. The drawables use the city's local frame.
 */
export function readCityPaths(base: BaseCity) {
	const { terrain } = base;
	const { movement, rail } = readBaseCityNetwork(base);
	const skywalks = readCitySkywalks(
		base.site,
		base.layout.plan.identity.scope,
		base.readBuildings(),
		movement,
		rail
	);
	const details = skywalks.spans.length ? base.readConnectionDetails(skywalks) : undefined;
	const transit = projectTransitLine(rail, terrain);
	const access = readStationAccess(base, skywalks, rail);
	const counts = { lane: 0, bridge: 0, 'bridge-approach': 0, stair: 0, 'station-dock': 0 };
	for (const { kind } of movement.network.edges) counts[kind]++;
	return {
		movement,
		rail,
		landmarks: [
			...transit.landmarks,
			...movement.network.edges
				.filter(({ kind }) => kind === 'bridge')
				.flatMap(({ points }) => points.map(base.toLocal))
		],
		skywalks,
		tiles: details?.drawables ?? base.tiles,
		...access,
		/** Number of links of each kind, and of stations on the line. */
		counts: { ...counts, station: rail?.stations.length ?? 0, skywalk: skywalks.spans.length },
		walkways: projectMovement(movement.network, drawing, terrain).drawables,
		connections: details?.links ?? [],
		transit: transit.drawables
	};
}

/** The movement layer of one base city. */
export type CityPaths = ReturnType<typeof readCityPaths>;

/**
 * Styles the base city and its movement layer for one focus. The focus menu offers only what
 * this city holds, and the default puts the paths in front of see-through houses.
 */
export function presentCityPaths(
	base: BaseCity,
	paths: CityPaths,
	requested: PathsFocusChoice | undefined,
	view: View,
	showRoute: boolean
) {
	const focus = pathsFocusPreset.selectFocus(
		[
			'terrain',
			'water',
			'lanes',
			'walkways',
			...(base.holdings.parcels.length ? ['parcels', 'merged-units'] : []),
			...Object.entries(base.districts.shares)
				.filter(([, share]) => share > 0)
				.map(([kind]) => kind),
			...(paths.rail ? ['transit'] : [])
		],
		requested,
		view === 'plan' ? 'plan' : 'paths'
	);
	const highlight = showRoute ? paths.highlight : [];
	const context = base.present(focus.readLevel, paths.tiles, {
		connections: paths.connections,
		showConnections: readDisplayPresentation(focus.readLevel('walkways')).visible
	});
	return {
		focus,
		drawables: [
			...base.ground,
			...paths.tiles,
			...paths.connections,
			...paths.walkways,
			...paths.transit,
			...highlight
		],
		presentation: pathsPresentation(
			context,
			paths.walkways,
			paths.transit,
			highlight,
			focus.active,
			showRoute
		)
	};
}
