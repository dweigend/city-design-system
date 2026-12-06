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
import {
	groundLanes,
	groundSurvey,
	type CityMovementHoldings,
	type GroundCacheOptions,
	type SurveyedBridges
} from './ground';
import type { CommittedBridgeDecks, CityMovementKind } from './links';
import { addStationAccess } from './dock-access';
import { cityRail, type CityRailOptions } from './rail';
import { stairSurvey } from './stairs';
import type { CityMovementBounds, LaneCache } from './lane-cache';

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

/** Surveys regional rail against the layout, its optional edited holdings and column or obstacle clearance. */
export function readCityRail(
	site: CitySite,
	layout: CityGrid,
	columns: readonly CityColumn[],
	options: CityRailOptions,
	occupied?: readonly RailObstacle[],
	holdings?: CityMovementHoldings
) {
	return cityRail(
		site,
		layout,
		groundSurvey(site, layout, holdings),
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
	return composeMovement({
		site,
		layout,
		columns,
		rail,
		occupied,
		publicCrossing,
		committedBridges
	}).movement;
}

/** The lane and frontage inputs for movement, defaulting to the layout's city parcel plan. */
export type { CityMovementHoldings } from './ground';

/** Inputs in world meters. Keep supplied holdings, their geometry and the layout immutable. */
export type CityMovementInput = Readonly<{
	site: CitySite;
	layout: CityGrid;
	columns: readonly CityColumn[];
	rail?: ReturnType<typeof readCityRail>;
	occupied?: readonly RailObstacle[];
	publicCrossing?: PublicCrossing;
	committedBridges?: CommittedBridgeDecks;
	holdings?: CityMovementHoldings;
}>;

/** Inclusive XY bounds of a terrain change, in world meters. */
export type { CityMovementBounds } from './lane-cache';

/** Ordered movement graph and portal IDs detached from the construction cache. */
export type CityMovement = Readonly<{
	network: MovementNetwork<CityMovementKind>;
	portalNodeIds: ReadonlyMap<string, string>;
}>;

/** Builds a fresh network from the layout and optional holdings. Edge order and routing ties
 * follow the movement-network contract. Invalid graph input throws and inputs are left intact. */
export function createCityMovement(input: CityMovementInput): CityMovement {
	return composeMovement(input).movement;
}

/** Owns lane results for successive immutable inputs within one plan. A read commits only on
 * success and reports how many active lanes were computed. Bounds, when supplied, must enclose
 * every terrain sample changed since the preceding successful read. A changed sampler or terrain
 * revision without bounds invalidates all lanes. Selected bridge surveys may be reused on unchanged
 * terrain. Station access is surveyed each read. */
export function createCityMovementSession(): Readonly<{
	read(
		input: CityMovementInput,
		terrainBounds?: readonly CityMovementBounds[]
	): CityMovement & Readonly<{ recomputedLaneCount: number }>;
}> {
	let previous: MovementSessionState | undefined;
	return {
		read(input, terrainBounds) {
			const { layout, site } = input;
			const reusable = previous && matchesPlan(previous.layout, layout) ? previous : undefined;
			const bridges =
				reusable && matchesTerrain(reusable, site, terrainBounds) ? reusable.bridges : undefined;
			const result = composeMovement(input, {
				previous: reusable?.cache,
				terrainBounds,
				bridges
			});
			const lanes = required(result.lanes, 'movement lane cache');
			previous = {
				layout,
				cache: lanes.cache,
				bridges: required(result.bridges, 'bridge surveys'),
				surfaceUpper: site.readSurfaceUpperM,
				valley: site.valley
			};
			return { ...result.movement, recomputedLaneCount: lanes.readRecomputedLaneCount() };
		}
	};
}

type MovementSessionState = {
	layout: CityGrid;
	cache: LaneCache;
	bridges: SurveyedBridges;
	surfaceUpper: CitySite['readSurfaceUpperM'];
	valley: CitySite['valley'];
};

function matchesPlan(a: CityGrid, b: CityGrid) {
	return a.growth.planScope === b.growth.planScope && a.variant === b.variant && a.seed === b.seed;
}

function matchesTerrain(
	state: MovementSessionState,
	site: CitySite,
	bounds?: readonly CityMovementBounds[]
) {
	return (
		!bounds?.length &&
		state.cache.sampleGround === site.sampleGround &&
		state.cache.revision === site.terrainRevision?.() &&
		state.surfaceUpper === site.readSurfaceUpperM &&
		state.valley === site.valley
	);
}

function composeMovement(
	{
		site,
		layout,
		columns,
		rail,
		occupied,
		publicCrossing,
		committedBridges,
		holdings
	}: CityMovementInput,
	cacheOptions?: GroundCacheOptions
) {
	const { levelHeightM } = site.recipe ?? riverCityRecipe;
	const ground = groundLanes(
		site,
		layout,
		publicCrossing,
		committedBridges,
		holdings,
		cacheOptions
	);
	const clearColumns = occupied
		? occupiedClearance(() => occupied)
		: columnClearance(columns, layout.datumZ, levelHeightM);
	const stair = stairSurvey(site, ground.clear, clearColumns);
	const nodes = new Map<string, MovementNode>();
	for (const node of ground.nodes.values()) nodes.set(node.id, node);
	for (const node of ground.frontage.values()) nodes.set(node.id, node);
	if (rail)
		addStationAccess(nodes, ground.links, rail.stations, layout.datumZ, levelHeightM, stair);
	return {
		movement: {
			network: createMovementNetwork([...nodes.values()], ground.links),
			portalNodeIds: ground.portalNodeIds
		},
		lanes: ground.cache,
		bridges: ground.bridges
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
