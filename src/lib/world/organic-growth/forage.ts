import { defaults } from '../../../config/organic-growth';
import { distance, isFiniteVector, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import {
	buildClearanceRoute,
	createTerrainSampler,
	readGroundClearance,
	type SubsurfaceObstacle,
	type TerrainSpec
} from '../../domain/subsurface';
import { readDivideCatchment } from './drivers';

const forageServices = ['root', 'water', 'energy', 'drainage'] as const;
export type ForageSite = Readonly<{
	address: string;
	position: Vec3;
	service: (typeof forageServices)[number];
}>;

export function validateForageSite({ address, position, service }: ForageSite) {
	if (typeof address !== 'string' || !address.trim())
		throw new RangeError('Expected a named forage address');
	if (!forageServices.includes(service)) throw new RangeError('Invalid forage service');
	if (!isFiniteVector(position, 3)) throw new RangeError('Expected a finite forage position');
}

export function validateForageParams(
	sinks: readonly ForageSite[] = [],
	clearanceM: number = defaults.rootClearanceM
) {
	if (typeof clearanceM !== 'number' || !Number.isFinite(clearanceM) || clearanceM < 0)
		throw new RangeError('Invalid forage clearance');
	if (!Array.isArray(sinks)) throw new RangeError('Expected forage sinks');
	sinks.forEach(validateForageSite);
}

export function buildForageNetwork(
	source: ForageSite,
	sinks: readonly ForageSite[],
	obstacles: readonly SubsurfaceObstacle[],
	clearanceM: number = defaults.rootClearanceM,
	terrainSpec?: TerrainSpec
) {
	validateForageParams(sinks, clearanceM);
	validateForageSite(source);
	const terrain = terrainSpec && createTerrainSampler(terrainSpec);
	const options = readDivideCatchment(
		source.position,
		sinks.filter((sink) => sink.service === source.service && sink.address !== source.address)
	);
	for (const sink of options) {
		const points = buildClearanceRoute(source.position, sink.position, obstacles, {
			margin: clearanceM,
			acceptsSegment: terrain && ((a, b) => readGroundClearance(terrain, a, b, clearanceM))
		});
		if (!points) continue;
		return {
			id: encodeKey([source.address, 'forage', sink.address]),
			source: source.address,
			sink: sink.address,
			service: source.service,
			points,
			lengthM: points
				.slice(1)
				.reduce((total, point, index) => total + distance(points[index], point), 0)
		};
	}
}
