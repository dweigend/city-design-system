import { defaults } from '../../../config/organic-growth';
import {
	displacement,
	interpolation,
	isFiniteVector,
	scaled,
	sum,
	unitVector,
	type Bounds3,
	type Vec3
} from '../../core/geometry';
import type { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';
import {
	readClearSegment,
	validateSubsurfaceBounds,
	type SubsurfaceObstacle
} from '../../domain/subsurface';
import { validateVacancy, type VolumePassport } from '../../domain/volume-passport';
import { readClaimSunlight } from './drivers';

export type GrowthCell = Readonly<{
	address: string;
	bounds: Bounds3;
	vacancy: VolumePassport['vacancy'];
}>;

const up: Vec3 = /* Exact arithmetic: positive world vertical. */ [0, 0, 1];
const noOffset = /* Exact arithmetic: do not expand beyond the given axis. */ 0;
const axes = /* Exact arithmetic: the world coordinate axes. */ [0, 1, 2] as const;
const half = /* Exact arithmetic: split a segment into equal halves. */ 0.5;
const fullTurn = /* Exact arithmetic: a full revolution in radians. */ 2 * Math.PI;
const goldenAngle =
	/* Exact arithmetic: 2π / φ². */ Math.PI *
	(3 - Math.sqrt(/* Exact arithmetic: the golden ratio uses the square root of five. */ 5));

function finite(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function withAxis([x, y, z]: Vec3, axis: number, offset: number): Vec3 {
	const point: [number, number, number] = [x, y, z];
	point[axis] += offset;
	return point;
}

export function validateTissueRatio(ratio: number = defaults.organicSubdivisionRatio) {
	if (!finite(ratio) || ratio <= 0 || ratio >= 1)
		throw new RangeError('Tissue split ratio must be inside (0, 1)');
}

export function validateGrowthCell(cell: GrowthCell) {
	validateSubsurfaceBounds(cell.bounds);
	validateVacancy(cell.vacancy);
}

export function buildDivideTissue(
	cell: GrowthCell,
	random: Random,
	ratio: number = defaults.organicSubdivisionRatio
) {
	validateTissueRatio(ratio);
	validateGrowthCell(cell);
	if (!cell.vacancy.vacant) return [];
	const { min, max } = cell.bounds;
	const extent = displacement(min, max);
	const longest = Math.max(...extent);
	const [axis] = random.derive(cell.address).sample(axes.filter((i) => extent[i] === longest));
	const split = min[axis] + longest * ratio;
	return [
		{ min, max: withAxis(max, axis, split - max[axis]) },
		{ min: withAxis(min, axis, split - min[axis]), max }
	].map((bounds, index) => ({
		address: encodeKey([cell.address, 'daughter', String(index)]),
		parent: cell.address,
		bounds,
		vacancy: { ...cell.vacancy }
	}));
}

export type SproutSite = Readonly<{ address: string; core: Vec3; rank: number }>;

export function validateSproutDimensions(
	radiusM: number = defaults.organicSproutRadiusM,
	riseM: number = defaults.organicSproutRiseM
) {
	if (![radiusM, riseM].every((dimension) => finite(dimension) && dimension > 0))
		throw new RangeError('Invalid phyllotaxis site or dimensions');
}

export function validateSproutSite({ address, core, rank }: SproutSite) {
	if (typeof address !== 'string' || !address.trim())
		throw new RangeError('Expected a named sprout address');
	if (!isFiniteVector(core, 3) || !Number.isSafeInteger(rank) || rank < 0)
		throw new RangeError('Invalid phyllotaxis site or dimensions');
}

export function buildSproutSpiral(
	site: SproutSite,
	random: Random,
	radiusM: number = defaults.organicSproutRadiusM,
	riseM: number = defaults.organicSproutRiseM
) {
	const { address, core, rank } = site;
	validateSproutSite(site);
	validateSproutDimensions(radiusM, riseM);
	const phase = random.derive('spiral-phase').number({ max: fullTurn });
	const angle = phase + rank * goldenAngle;
	return {
		address: encodeKey([address, 'sprout', String(rank)]),
		parent: address,
		rank,
		angle,
		position: sum(core, [radiusM * Math.cos(angle), radiusM * Math.sin(angle), rank * riseM])
	};
}

export type LightSite = Readonly<{
	address: string;
	position: Vec3;
	sunDirection: Vec3;
	exposure: number;
	vacancy: VolumePassport['vacancy'];
}>;

export function validateReachLength(lengthM: number = defaults.organicReachLengthM) {
	if (!finite(lengthM) || lengthM <= 0) throw new RangeError('Invalid phototropic reach');
}

export function validateLightSite(site: LightSite) {
	if (!isFiniteVector(site.position, 3) || !isFiniteVector(site.sunDirection, 3))
		throw new RangeError('Expected finite light site and sun direction');
	validateVacancy(site.vacancy);
	readClaimSunlight(up, site.sunDirection, site.exposure);
}

export function buildReachForLight(
	site: LightSite,
	obstacles: readonly SubsurfaceObstacle[],
	lengthM: number = defaults.organicReachLengthM
) {
	const { address, position, sunDirection, exposure } = site;
	validateReachLength(lengthM);
	validateLightSite(site);
	const sunlight = readClaimSunlight(up, sunDirection, exposure);
	if (!site.vacancy.vacant) return;
	const direction = unitVector(sum(up, scaled(unitVector(sunDirection), sunlight)));
	const tip = sum(position, scaled(direction, lengthM));
	if (!readClearSegment(position, tip, obstacles, noOffset)) return;
	const middle = interpolation(position, tip, half);
	const reach = scaled(up, lengthM);
	const bounds = {
		min: sum(position, [-lengthM * half, -lengthM * half, noOffset]),
		max: sum(sum(position, reach), [lengthM * half, lengthM * half, noOffset])
	};
	return {
		address: encodeKey([address, 'light-shoot']),
		parent: address,
		sunlight,
		shoot: [position, middle, tip] as const,
		volume: {
			min: sum(bounds.min, [
				Math.min(0, tip[0] - position[0]),
				Math.min(0, tip[1] - position[1]),
				noOffset
			]),
			max: sum(bounds.max, [
				Math.max(0, tip[0] - position[0]),
				Math.max(0, tip[1] - position[1]),
				noOffset
			])
		}
	};
}
