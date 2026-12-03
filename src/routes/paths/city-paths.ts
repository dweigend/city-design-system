import {
	createCityRailSurvey,
	readCityCrossingHeads,
	readCityMovement,
	readCityRail,
	type CityMovementKind
} from '../../lib/world/city-movement';
import {
	pathsFocusPreset,
	pathsPresentation,
	projectMovement,
	projectMovementRoute,
	projectTransitLine,
	type MovementDrawing,
	type PathsFocusChoice
} from '../../lib/scene/paths-projection';
import type { View } from '../../lib/scene/stage';
import type { BaseCity } from '../_base-city/base-city';

/** How each surveyed link is drawn: lanes lie in the ground plan, the rest is built. */
const drawing: Record<CityMovementKind, MovementDrawing> = {
	lane: 'ground',
	bridge: 'bridge',
	stair: 'stairs',
	'station-dock': 'deck'
};

type Movement = ReturnType<typeof readCityMovement>;

type Walk = ReturnType<Movement['network']['readRoute']>;

const cheaper = (a: Walk, b: Walk) => (b && (!a || b.cost < a.cost) ? b : a);
const longer = (a: Walk, b: Walk) => (b && (!a || b.cost > a.cost) ? b : a);

/** The longest shortest walk from a house door to its nearest platform: the house the station
 * serves worst shows most of the network. Equal walks keep the first house. */
function stationWalk(base: BaseCity, movement: Movement, rail: ReturnType<typeof readCityRail>) {
	const { network, portalNodeIds } = movement;
	const platforms = (rail?.stations ?? [])
		.map(({ id }) => 'station/' + id)
		.filter((id) => network.readNode(id));
	const nearest = (door: string) =>
		platforms.map((platform) => network.readRoute(door, platform)).reduce<Walk>(cheaper, undefined);
	return base.houses
		.flatMap(({ portalId }) => portalNodeIds.get(portalId) ?? [])
		.map(nearest)
		.reduce<Walk>(longer, undefined);
}

/**
 * Surveys the movement layer of the base city: its lanes and crossings, the elevated rail that
 * clears every house, the stairs and docks of its stations, and the longest walk from a house door
 * to its nearest station. Coordinates are world meters; the drawables use the city's local frame.
 */
export function readCityPaths(base: BaseCity) {
	const { site, layout, columns, terrain } = base;
	const occupied = base.houses.flatMap(({ roofs }) =>
		roofs.map(({ footprint, topZ }) => ({ outline: footprint, topM: topZ }))
	);
	const heads = readCityCrossingHeads(layout);
	const rail = readCityRail(
		site,
		layout,
		columns,
		createCityRailSurvey(site, layout, heads),
		occupied
	);
	const movement = readCityMovement(site, layout, columns, rail, occupied);
	const route = stationWalk(base, movement, rail);
	const counts = { lane: 0, bridge: 0, stair: 0, 'station-dock': 0 };
	for (const { kind } of movement.network.edges) counts[kind]++;
	return {
		movement,
		rail,
		route,
		/** Number of links of each kind, and of stations on the line. */
		counts: { ...counts, station: rail?.stations.length ?? 0 },
		walkways: projectMovement(movement.network, drawing, terrain).drawables,
		transit: projectTransitLine(rail, terrain).drawables,
		highlight: route
			? projectMovementRoute(movement.network, route, drawing, terrain).drawables
			: []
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
	return {
		focus,
		drawables: [...base.drawables, ...paths.walkways, ...paths.transit, ...highlight],
		presentation: pathsPresentation(
			base.present(focus.readLevel),
			paths.walkways,
			paths.transit,
			highlight,
			focus.active,
			showRoute
		)
	};
}
