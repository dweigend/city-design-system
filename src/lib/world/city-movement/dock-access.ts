import { required } from '../../core/invariant';
import type { MovementNode } from '../../domain/movement-network';
import type { CitySite } from '../city-site';
import type { occupiedClearance } from './clearance';
import type { cityRail } from './rail';
import type { stairSurvey } from './stairs';
import { link, raised, stationDockClear, support, type Link } from './links';
import { readSurfaceBound } from './terrain-bound';

export function addStationAccess(
	nodes: Map<string, MovementNode>,
	links: Link[],
	stations: NonNullable<ReturnType<typeof cityRail>>['stations'],
	datumZ: number,
	levelHeightM: number,
	stair: ReturnType<typeof stairSurvey>,
	{ site, clearColumns }: { site: CitySite; clearColumns: ReturnType<typeof occupiedClearance> }
) {
	const readSpanUpperM = readSurfaceBound(site);
	for (const station of stations) {
		const approach = required(nodes.get(station.approachId), 'rail approach');
		const z = station.position[2];
		const level = Math.round((z - datumZ) / levelHeightM);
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
			links.push(access);
			continue;
		}
		if (!stationDockClear(top, platform, readSpanUpperM, clearColumns)) continue;
		if (!nodes.has(top.id)) {
			const access = stair('station-stair/' + station.id, approach, top);
			if (!access) continue;
			nodes.set(top.id, top);
			links.push(access);
		}
		nodes.set(platform.id, platform);
		links.push(
			link('dock/' + station.id, 'station-dock', top, platform, [], [support(approach, top)])
		);
	}
}
