import { bodyDefaults } from '../../../config/house';
import {
	displacement,
	interpolation,
	isFiniteVector,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import { collidesWithBodies } from './body-collision';
import type { BodySite } from './body-site';
import { readBodyBounds, readBodyPoints, type BodyRegistry, type PlacedBody } from './body-state';
import {
	createBodyTransform,
	origin,
	readRotation,
	transformBody,
	up,
	worldEast
} from './body-transform';
import type { PoseOptions, SkipReason } from './contract';
import { poseStories } from './pose-stories';
import { readPoseBearing, type PoseBearing } from './pose-bearings';

type PosedBody = Readonly<{ placed: PlacedBody; bearing?: PoseBearing }>;

function readBodyCenter(placed: PlacedBody) {
	const { min, max } = readBodyBounds(placed);
	return interpolation(min, max, /* Exact arithmetic: midpoint of the body bounds. */ 0.5);
}

function readPolarOffset(center: Vec3, pivot: Vec3, radiusM: number): Vec3 {
	const [east, north] = displacement(pivot, center);
	const radius = Math.hypot(east, north);
	if (radius === 0) return scaled(worldEast, radiusM);
	const planRadial: Vec3 = /* Exact arithmetic: radial offset stays horizontal. */ [east, north, 0];
	return scaled(planRadial, radiusM / radius - 1);
}

function poseTurn(placed: PlacedBody, options: PoseOptions, site: BodySite) {
	const center = readBodyCenter(placed);
	const pivot = options.pivot ?? (options.type === 'polar' ? site.center : center);
	const angle = options.yaw ?? options.angle ?? 0;
	const direction = readRotation({ ...options, yaw: angle });
	const radial =
		options.type === 'polar' && options.radiusM !== undefined
			? readPolarOffset(center, pivot, options.radiusM)
			: origin;
	const offset = sum(options.offset ?? origin, direction(radial));
	return transformBody(placed, createBodyTransform(direction, pivot, offset));
}

function checkStoryPose(placed: PlacedBody, setbackM: number) {
	const [width, depth] = placed.dimensions;
	if (
		placed.type === 'ribbon' ||
		placed.stories < /* Exact arithmetic: a story pose needs an upper and a lower level. */ 2 ||
		placed.stories > bodyDefaults.bodyPoseStoryLimit
	)
		throw new RangeError('Pose needs a supported number of solid stories');
	if (setbackM + setbackM >= Math.min(width, depth))
		throw new RangeError('Setback exhausts the upper stories');
}

function poseSection(placed: PlacedBody, options: PoseOptions) {
	const existing = placed.storyPose;
	const oldSetback = existing?.setbackM ?? 0;
	const setbackM =
		options.type === 'setback'
			? oldSetback + (options.stepM ?? bodyDefaults.bodySetbackM)
			: oldSetback;
	checkStoryPose(placed, setbackM);
	return poseStories(placed, { setbackM, angle: (existing?.angle ?? 0) + (options.angle ?? 0) });
}

function readBearingOffset(
	placed: PlacedBody,
	host: PlacedBody,
	options: PoseOptions,
	reach: number
) {
	if (options.type !== 'hang') return scaled(placed.pose.east, reach);
	const drop = options.dropM ?? bodyDefaults.bodyHangM;
	const verticalShift = readBodyBounds(host).min[2] - readBodyBounds(placed).max[2] - drop;
	return scaled(up, verticalShift);
}

function poseBearing(
	placed: PlacedBody,
	options: PoseOptions,
	entries: BodyRegistry,
	key: string
): PosedBody | SkipReason {
	if (!placed.hostId) return 'no-fit';
	const host = entries.get(placed.hostId)?.placed;
	if (!host) return 'no-fit';
	const reach = options.reachM ?? bodyDefaults.bodyCantileverM;
	const offset = readBearingOffset(placed, host, options, reach);
	const moved = transformBody(placed, createBodyTransform(readRotation({}), origin, offset));
	const mode = options.type === 'hang' ? 'tie' : 'moment';
	const bearing = readPoseBearing(moved, host, { id: `${key}/${placed.id}`, mode });
	return bearing ? { placed: moved, bearing } : 'no-fit';
}

function readPosedBody(
	placed: PlacedBody,
	options: PoseOptions,
	site: BodySite,
	entries: BodyRegistry,
	key: string
): PosedBody | SkipReason {
	switch (options.type) {
		case 'turn':
		case 'polar':
			return { placed: poseTurn(placed, options, site) };
		case 'twist':
			if (placed.stories === 1 && placed.type !== 'ribbon')
				return { placed: poseTurn(placed, options, site) };
			return { placed: poseSection(placed, options) };
		case 'setback':
			return { placed: poseSection(placed, options) };
		case 'cantilever':
		case 'hang':
			return poseBearing(placed, options, entries, key);
	}
}

export function applyPose(
	placed: PlacedBody,
	options: PoseOptions,
	site: BodySite,
	entries: BodyRegistry,
	key: string
): PosedBody | SkipReason {
	try {
		const result = readPosedBody(placed, options, site, entries, key);
		if (typeof result === 'string') return result;
		if (!readBodyPoints(result.placed).every((point) => isFiniteVector(point, 3))) return 'no-fit';
		if (collidesWithBodies(result.placed, entries)) return 'collision';
		return result;
	} catch (error) {
		if (error instanceof RangeError) return 'no-fit';
		throw error;
	}
}
