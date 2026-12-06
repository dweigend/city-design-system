import { accessDeckThicknessM, accessObjectParams } from '../../domain/movement-network';
import type { occupiedClearance } from './clearance';
import type { Vec3 } from '../../core/geometry';
import type { MovementLink, MovementNode } from '../../domain/movement-network';
import { defaults } from '../../../config/city-movement';
import type { TerrainSurfaceBound } from './terrain-bound';

/** The movement roles supplied by the city adapter. */
export type CityMovementKind = 'lane' | 'bridge-approach' | 'bridge' | 'stair' | 'station-dock';
export type Link = MovementLink<CityMovementKind>;
export type CommittedBridgeDecks = ReadonlyMap<string, Required<Pick<Link, 'via' | 'supports'>>>;

function linkLength(a: Vec3, b: Vec3, via: readonly Vec3[]) {
	let previous = a;
	let cost = 0;
	for (let i = 0; i <= via.length; i++) {
		const point = i === via.length ? b : via[i];
		cost += Math.hypot(point[0] - previous[0], point[1] - previous[1], point[2] - previous[2]);
		previous = point;
	}
	return cost;
}

export function link(
	id: string,
	kind: CityMovementKind,
	a: MovementNode,
	b: MovementNode,
	via: readonly Vec3[] = [],
	supports?: Link['supports'],
	lane?: Link['lane']
): Link {
	const cost = linkLength(a.position, b.position, via);
	const ratio =
		kind === 'stair' || lane?.surface === 'stairs'
			? defaults.stairCostRatio
			: lane?.hierarchy.some((role) => role === 'main' || role === 'promenade')
				? defaults.preferredLaneCostRatio
				: 1;
	return {
		id,
		kind,
		nodeIds: [a.id, b.id],
		cost: cost * ratio,
		...(lane ? { lane } : {}),
		via,
		...(supports ? { supports } : {})
	};
}

export function support(base: MovementNode, top: MovementNode) {
	return { base: base.position, top: top.position };
}

export function raised(node: MovementNode, level: number, z: number): MovementNode {
	return {
		id: 'level/' + level + '/' + node.id,
		level,
		position: [node.position[0], node.position[1], z]
	};
}

export function stationDockClear(
	top: MovementNode,
	platform: MovementNode,
	readSpanUpperM: TerrainSurfaceBound | undefined,
	clear?: ReturnType<typeof occupiedClearance>
) {
	const [x, y, z] = top.position;
	const [a, b] = platform.position;
	const width = accessObjectParams.walkway.width.default / 2;
	if (x === a && y === b) return true;
	const underside = z - accessDeckThicknessM;
	const buildingsClear =
		!clear ||
		clear(
			underside,
			/* Exact arithmetic: ship the surveyed level without vertical offset. */ 0,
			width
		)(top.position, platform.position);
	return (
		buildingsClear &&
		readSpanUpperM !== undefined &&
		readSpanUpperM([x, y], [a, b], width) < underside
	);
}
