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

export function link(
	id: string,
	kind: CityMovementKind,
	a: MovementNode,
	b: MovementNode,
	via: readonly Vec3[] = [],
	supports?: Link['supports'],
	lane?: Link['lane']
): Link {
	const points = [a.position, ...via, b.position];
	let cost = 0;
	for (let i = 1; i < points.length; i++) {
		const [x, y, z] = points[i];
		const [u, v, w] = points[i - 1];
		cost += Math.hypot(x - u, y - v, z - w);
	}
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
