/** Module: Matches addressed occupied building ports and assembles their public and service graphs. */
import { defaults } from '../../../config/vertical-city';
import type { PortFrame } from '../../core/object';
import { createPolygonIndex } from '../../core/polygon-index';
import type { Vec3 } from '../../core/geometry';
import {
	createConnectedMovement,
	createCityRailSurvey,
	readCityCrossingHeads,
	readCityMovement,
	readCityRail
} from '../city-movement';
import type { PlacedParcelHouse } from '../city-growth';
import { connections } from './graph';
import { createVerticalMatches, obstructs, type VerticalMatchInput } from './match';
import { readOccupiedBuilding, readTerminalStock, type EntranceApproach } from './occupancy';
import { readEntranceApproach, approachVolume, terrainUpper } from './approach';
import { readInfrastructure } from './infrastructure';

export {
	/** Fully rematches the supplied active snapshot in role, distance and canonical pair order. */
	createVerticalMatches,
	/** The physical snapshot and terrain bounds callback supplied to a full rematch. */
	type VerticalMatchInput
} from './match';
export type {
	/** Authored terminal and committed circulation data on an occupied face. */
	BuildingPort,
	/** Roles of city ports. */
	CityPortRole,
	/** Face-local rectangular opening committed at one named socket. */
	PortOpening,
	/** The three roles with physical sections and route assembly. */
	VerticalRole,
	/** Physical section relative to an endpoint's deck plane or pipe axis. */
	VerticalSection,
	/** Spatial obstruction with a counterclockwise convex outline and vertical limits in meters. */
	VerticalSolid,
	/** A committed pair, measured centerline and the exact bounding section used for clearance. */
	VerticalSpan
} from './types';
/** Validated route from a public portal to a building entrance, in world meters. */
export type { EntranceApproach } from './occupancy';
/** A one-way utility link; terminals are addressed separately from the pedestrian network. */
export type { ServiceEdge } from './graph';
/** Surveys each entrance segment across the usable stair width, including terrain and bank margins. */
export { readEntranceApproach } from './approach';
/** Reads world-space shell parts for buildings with committed openings. */
export { readConnectedBuildings } from './shell';

type Survey = Parameters<typeof readCityMovement>;

/** Composes a full rematch over placed houses and the active public survey. All coordinates
 * are world meters. Supply the entire stock, including off-frame obstructions. */
export function readVerticalCity(
	site: Survey[0],
	layout: Survey[1],
	columns: Survey[2],
	buildings: readonly PlacedParcelHouse[],
	rail?: ReturnType<typeof readCityRail>
) {
	const planId = JSON.stringify([layout.plan.identity?.scope, layout.variant, layout.seed]);
	const occupied = buildings.map((building) => readOccupiedBuilding(planId, building));
	const railObstacles = occupied.flatMap(({ solids }) =>
		solids.map(({ outline, top }) => ({ outline, topM: top }))
	);
	const infrastructure =
		rail ??
		readCityRail(
			site,
			layout,
			columns,
			createCityRailSurvey(site, layout, readCityCrossingHeads(layout)),
			railObstacles
		);
	const ground = readCityMovement(site, layout, columns, infrastructure, railObstacles);
	return composeVerticalCity(
		occupied,
		ground,
		(footprint) => terrainUpper(site, footprint),
		(a, b) => readEntranceApproach(site, a, b),
		infrastructure
	);
}

/** Builds physical candidates, openings and separate movement and service graphs from one
 * placed stock and an already surveyed ground network. Positions and bounds are in world meters. */
export function createVerticalCity(
	planId: string,
	buildings: readonly PlacedParcelHouse[],
	ground: ReturnType<typeof readCityMovement>,
	terrainUpperM: VerticalMatchInput['terrainUpperM'],
	readApproach: (from: Vec3, to: PortFrame) => EntranceApproach | undefined,
	rail?: ReturnType<typeof readCityRail>
) {
	return composeVerticalCity(
		buildings.map((building) => readOccupiedBuilding(planId, building)),
		ground,
		terrainUpperM,
		readApproach,
		rail
	);
}

function composeVerticalCity(
	occupied: readonly ReturnType<typeof readOccupiedBuilding>[],
	ground: ReturnType<typeof readCityMovement>,
	terrainUpperM: VerticalMatchInput['terrainUpperM'],
	readApproach: (from: Vec3, to: PortFrame) => EntranceApproach | undefined,
	rail: ReturnType<typeof readCityRail>,
	peopleOnly = false
) {
	const publicNodes = new Set(
		ground.network.edges.filter(({ kind }) => kind === 'lane').flatMap(({ nodeIds }) => nodeIds)
	);
	const housing = occupied.flatMap(({ solids }) => solids);
	const obstructions = [...housing, ...readInfrastructure(ground.network, rail)];
	const index = createPolygonIndex(obstructions);
	const clear = (from: Vec3, frame: PortFrame) => {
		const path = readApproach(from, frame);
		if (!path) return;
		const points = [from, ...path.via, frame.origin];
		const blocked = points.slice(1).some((to, i) => {
			const swept = approachVolume(points[i], to);
			return swept && index.someCandidate(swept.outline, (solid) => obstructs(swept, solid));
		});
		if (!blocked) return path;
	};
	const stock = occupied
		.toSorted((a, b) => (a.owner < b.owner ? -1 : Number(a.owner > b.owner)))
		.map((entry) => {
			const { building } = entry;
			const id = ground.portalNodeIds.get(building.portal.id);
			const node = id && publicNodes.has(id) ? ground.network.readNode(id) : undefined;
			return readTerminalStock(
				entry,
				node ? { ground: node, readApproach: clear } : undefined,
				peopleOnly
			);
		});
	const entranceStairs = stock.flatMap(({ owner, entranceStair }) => {
		const volume = entranceStair && approachVolume(...entranceStair);
		return volume ? [{ ...volume, id: 'public-approach/' + owner }] : [];
	});
	const result = createVerticalMatches({
		owners: new Set(stock.map(({ owner }) => owner)),
		oneSpanPerPair: peopleOnly,
		...(peopleOnly && { minimumPeopleNormalDot: defaults.skywalkMinNormalDot }),
		ports: stock.flatMap(({ ports }) => ports),
		obstacles: [...obstructions, ...entranceStairs],
		terrainUpperM
	});
	const { nodes, edges, services } = connections(result.spans);
	return {
		...result,
		stock,
		rail,
		portalNodeIds: ground.portalNodeIds,
		movement: createConnectedMovement(ground, nodes, edges),
		services: {
			terminals: result.spans.filter(({ role }) => role !== 'people').flatMap(({ ports }) => ports),
			edges: services
		}
	};
}

/** Selects whole spans for the study window and detail limit, in canonical match order. */
export { readVisibleVerticalLinks } from './display';

/** Connects occupied faces in the lower cityscape with one reachable skywalk per building pair.
 * Uses the existing public network, including its access and viaduct obstructions. */
export function readCitySkywalks(
	site: Survey[0],
	planId: string,
	buildings: readonly PlacedParcelHouse[],
	ground: ReturnType<typeof readCityMovement>,
	rail?: ReturnType<typeof readCityRail>
) {
	return composeVerticalCity(
		buildings.map((building) => readOccupiedBuilding(planId, building)),
		ground,
		(footprint) => terrainUpper(site, footprint),
		(a, b) => readEntranceApproach(site, a, b),
		rail,
		true
	);
}
