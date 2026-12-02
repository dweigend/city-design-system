/** Module: Matches addressed occupied building ports and assembles their public and service graphs. */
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
import type { PlacedParcelHouse } from '../house-site';
import { connections } from './graph';
import { createVerticalMatches, obstructs, type VerticalMatchInput } from './match';
import { readBuildingSolids, readTerminalStock, type EntranceApproach } from './occupancy';
import { approach, approachVolume, terrainUpper } from './approach';
import { readInfrastructure } from './infrastructure';

export { createVerticalMatches, type VerticalMatchInput } from './match';
export type {
	BuildingPort,
	CityPortRole,
	PortOpening,
	VerticalRole,
	VerticalSection,
	VerticalSolid,
	VerticalSpan
} from './types';
export type { EntranceApproach } from './occupancy';
export type { ServiceEdge } from './graph';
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
	const occupied = buildings.flatMap((building) =>
		readBuildingSolids(building, building.space.id).map(({ outline, top }) => ({
			outline,
			topM: top
		}))
	);
	const infrastructure =
		rail ??
		readCityRail(
			site,
			layout,
			columns,
			createCityRailSurvey(site, layout, readCityCrossingHeads(layout)),
			occupied
		);
	const ground = readCityMovement(site, layout, columns, infrastructure, occupied);
	const planId = JSON.stringify([layout.plan.identity?.scope, layout.variant, layout.seed]);
	return createVerticalCity(
		planId,
		buildings,
		ground,
		(footprint) => terrainUpper(site, footprint),
		(a, b) => approach(site, a, b),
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
	const publicNodes = new Set(
		ground.network.edges.filter(({ kind }) => kind === 'lane').flatMap(({ nodeIds }) => nodeIds)
	);
	const housing = buildings.flatMap((building) => readBuildingSolids(building, building.space.id));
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
	const stock = buildings
		.toSorted((a, b) => (a.space.id < b.space.id ? -1 : Number(a.space.id > b.space.id)))
		.map((building) => {
			const id = ground.portalNodeIds.get(building.portal.id);
			const node = id && publicNodes.has(id) ? ground.network.readNode(id) : undefined;
			return readTerminalStock(
				building,
				planId,
				node ? { ground: node, readApproach: clear } : undefined
			);
		});
	const entranceStairs = stock.flatMap(({ owner, entranceStair }) => {
		const volume = entranceStair && approachVolume(...entranceStair);
		return volume ? [{ ...volume, id: 'public-approach/' + owner }] : [];
	});
	const result = createVerticalMatches({
		owners: new Set(stock.map(({ owner }) => owner)),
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
