/** Module: Composes city lanes, crossings and transit access into a graph. */
import { required } from '../../core/invariant';
import type { RailObstacle } from '../../domain/transit-line';
import type { CityColumn } from '../../domain/city-volume';
import {
	createMovementNetwork,
	type MovementNode,
	type MovementLink,
	type MovementNetwork
} from '../../domain/movement-network';
import { riverCityRecipe, type CityGrid, type CitySite, type PublicCrossing } from '../city-site';
import { defaults } from '../../../config/city-movement';
import { columnClearance, occupiedClearance } from './clearance';
import { groundLanes, groundSurvey } from './ground';
import {
	link,
	raised,
	support,
	type CommittedBridgeDecks,
	type Link,
	type CityMovementKind
} from './links';
import { cityRail, type CityRailOptions } from './rail';
import { stairSurvey } from './stairs';

export {
	/** Returns the first selected crossing's ordered head IDs, or an empty list without a crossing. */
	readCityCrossingHeads,
	/** Sets up two along-valley catchments and a terrain envelope around the first supplied head. */
	createCityRailSurvey,
	/** Surveys the city window for a low through line using local clearances and one catchment. */
	createLocalCityRailSurvey
} from './survey';

/** City adapter kinds. Chapter views may attach their own presentation to them. */
export type { CityMovementKind } from './links';

/** Recorded interior deck points and bearings keyed by the selected crossing ID. */
export type { CommittedBridgeDecks } from './links';

/** Caller-selected rail survey origin, station catchment centres and terrain upper bounds. */
export type { CityRailOptions } from './rail';

/** Grade allowance for bounding valley terrain and water between rail survey probes. */
export const cityRailTerrainSlopeBound = defaults.railTerrainSlopeBoundRatio;
/** Along-valley spacing available to callers laying out town station catchments. */
export const cityRailCatchmentSpacingM = defaults.railCatchmentSpacingM;

/** Surveys the regional rail once per city layout. */
export function readCityRail(
	site: CitySite,
	layout: CityGrid,
	columns: readonly CityColumn[],
	options: CityRailOptions,
	occupied?: readonly RailObstacle[]
) {
	return cityRail(
		site,
		layout,
		groundSurvey(site, layout),
		columns,
		options,
		(site.recipe ?? riverCityRecipe).levelHeightM,
		occupied
	);
}

/** Composes plan lanes, selected crossings and platform access into one graph.
 * Plan vertices retain ground/<plan-vertex> addresses, and portalNodeIds maps permanent entrances to graph nodes.
 * Dated stock can supply committed deck geometry for selected crossings. */
export function readCityMovement(
	site: CitySite,
	layout: CityGrid,
	columns: readonly CityColumn[],
	rail?: ReturnType<typeof readCityRail>,
	occupied?: readonly RailObstacle[],
	publicCrossing?: PublicCrossing,
	committedBridges?: CommittedBridgeDecks
) {
	const { levelHeightM } = site.recipe ?? riverCityRecipe;
	const ground = groundLanes(site, layout, publicCrossing, committedBridges);
	const clearColumns = occupied
		? occupiedClearance(() => occupied)
		: columnClearance(columns, layout.datumZ, levelHeightM);
	const stair = stairSurvey(site, ground.clear, clearColumns);
	const nodes = new Map(
		[...ground.nodes.values(), ...ground.frontage.values()].map((node) => [node.id, node])
	);
	const docks: Link[] = [];
	for (const station of rail?.stations ?? []) {
		const approach = required(nodes.get(station.approachId), 'rail approach');
		const z = station.position[2];
		const level = Math.round((z - layout.datumZ) / levelHeightM);
		const platform: MovementNode = {
			id: 'station/' + station.id,
			position: station.position,
			level
		};
		const top = raised(approach, level, z);
		if (top.position[0] === platform.position[0] && top.position[1] === platform.position[1]) {
			const access = stair('dock-stair/' + station.id, approach, platform);
			if (!access) continue;
			nodes.set(platform.id, platform);
			docks.push(access);
			continue;
		}
		if (!nodes.has(top.id)) {
			const access = stair('station-stair/' + station.id, approach, top);
			if (!access) continue;
			nodes.set(top.id, top);
			docks.push(access);
		}
		nodes.set(platform.id, platform);
		docks.push(
			link('dock/' + station.id, 'station-dock', top, platform, [], [support(approach, top)])
		);
	}
	return {
		network: createMovementNetwork([...nodes.values()], [...ground.links, ...docks]),
		portalNodeIds: ground.portalNodeIds
	};
}

/** Adds accepted indoor routes and building spans to the existing public network.
 * Candidate selection and service direction stay with the caller. */
export function createConnectedMovement(
	ground: ReturnType<typeof readCityMovement>,
	nodes: readonly MovementNode[],
	edges: readonly MovementLink<'interior' | 'skywalk'>[]
): MovementNetwork<CityMovementKind | 'interior' | 'skywalk'> {
	return createMovementNetwork(
		[...ground.network.nodes, ...nodes],
		[...ground.network.edges, ...edges]
	);
}

/** Surveys the supported deck geometry between two fixed bank landings. */
export { createCityBridge } from './bridge';

/** Physical width of a surveyed public bridge deck in meters. */
export const bridgeDeckWidthM = defaults.bridgeWidthM;
