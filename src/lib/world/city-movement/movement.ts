import type { CityColumn } from '../../domain/city-volume';
import {
	createMovementNetwork,
	type MovementNetwork,
	type MovementNode
} from '../../domain/movement-network';
import type { RailObstacle } from '../../domain/transit-line';
import { riverCityRecipe, type CityGrid, type CitySite, type PublicCrossing } from '../city-site';
import { columnClearance, occupiedClearance } from './clearance';
import { addStationAccess } from './dock-access';
import { groundLanes, type CityMovementHoldings, type GroundCacheOptions } from './ground';
import type { CityMovementKind, CommittedBridgeDecks } from './links';
import type { cityRail } from './rail';
import { stairSurvey } from './stairs';

/** Inputs in world meters. Keep supplied holdings, their geometry and the layout immutable. */
export type CityMovementInput = Readonly<{
	site: CitySite;
	layout: CityGrid;
	columns: readonly CityColumn[];
	rail?: ReturnType<typeof cityRail>;
	occupied?: readonly RailObstacle[];
	publicCrossing?: PublicCrossing;
	committedBridges?: CommittedBridgeDecks;
	holdings?: CityMovementHoldings;
}>;

/** Ordered movement graph and portal IDs detached from the construction cache. */
export type CityMovement = Readonly<{
	network: MovementNetwork<CityMovementKind>;
	portalNodeIds: ReadonlyMap<string, string>;
}>;

export function composeMovement(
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
		addStationAccess(nodes, ground.links, rail.stations, layout.datumZ, levelHeightM, stair, {
			site,
			clearColumns
		});
	return {
		movement: {
			network: createMovementNetwork([...nodes.values()], ground.links),
			portalNodeIds: ground.portalNodeIds
		},
		lanes: ground.cache,
		bridges: ground.bridges
	};
}
