import { bounds, type PlaceableObject } from '../../core/object';
import { type Vec2, type Vec3 } from '../../core/geometry';
import {
	createStairObject,
	createWalkwayObject,
	type MovementNetwork
} from '../../domain/movement-network';
import {
	createRailPierObject,
	createStationPlatformObject,
	railDeckThicknessM,
	railGuidewayWidthM,
	railVehicleClearanceM,
	type TransitLine
} from '../../domain/transit-line';
import { bridgeDeckWidthM } from '../city-movement';
import { rectangle } from './polygon';
import type { VerticalSolid } from './types';

function objectVolume(id: string, object: PlaceableObject): VerticalSolid {
	const { min, max } = bounds(object);
	return { id, outline: rectangle(min[0], max[0], min[1], max[1]), bottom: min[2], top: max[2] };
}

function railVolumes(rail: TransitLine) {
	const [a, b] = rail.points;
	const track: Vec2 = [b[0] - a[0], b[1] - a[1]];
	const length = Math.hypot(...track);
	const w = railGuidewayWidthM / 2;
	const side: Vec2 = [(-track[1] / length) * w, (track[0] / length) * w];
	const shift = ([x, y]: Vec3, edge: 'left' | 'right'): Vec2 => {
		const sign = edge === 'right' ? -1 : 1;
		return [x + sign * side[0], y + sign * side[1]];
	};
	return [
		{
			id: 'rail/guideway',
			outline: [shift(a, 'right'), shift(b, 'right'), shift(b, 'left'), shift(a, 'left')],
			bottom: a[2] - railDeckThicknessM,
			top: a[2] + railVehicleClearanceM
		},
		...rail.piers.map(({ base, top }, i) =>
			objectVolume('rail/pier/' + i, createRailPierObject('pier', base, top))
		),
		...rail.stations.map(({ id, position }) =>
			objectVolume('rail/station/' + id, createStationPlatformObject('station', position, track))
		)
	];
}

export function readInfrastructure(network: MovementNetwork, rail?: TransitLine): VerticalSolid[] {
	return [
		...network.edges.flatMap((edge) => {
			const { id, kind } = edge;
			if (kind === 'stair') return [objectVolume('public/' + id, createStairObject(edge))];
			if (kind === 'station-dock' || kind === 'bridge') {
				return [
					objectVolume(
						'public/' + id,
						createWalkwayObject(edge, kind === 'bridge' ? bridgeDeckWidthM : undefined)
					)
				];
			}
			return [];
		}),
		...(rail ? railVolumes(rail) : [])
	];
}
