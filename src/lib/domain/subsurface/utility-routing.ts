import { defaults } from '../../../config/subsurface';
import { isFiniteVector, type Vec3 } from '../../core/geometry';
import { buildClearanceRoute, readClearSegment } from './clearance';
import { readSegmentDistance, type SubsurfaceObstacle } from './obstacle-shapes';
import { readSoilStratum } from './soil';
import { readTerrainCorridorClearance } from './terrain-clearance';
import {
	serviceDepthBandsM,
	type Borehole,
	type GroundFit,
	type Riser,
	type Survey,
	type UtilitySpec
} from './utility-types';

type RouteClearance = Readonly<{ margin: number; clearanceM: number }>;

function hasProbeSpacing({ start, end }: Borehole, obstacles: readonly SubsurfaceObstacle[]) {
	return obstacles.every(
		({ axis }) =>
			!axis?.probe ||
			readSegmentDistance(start, end, axis.start, axis.end) >= defaults.probeSpacingM
	);
}

function hasRockToe({ end }: Borehole, survey: Survey) {
	const column = survey.columnAt?.(end);
	const bearing = column && readSoilStratum(column, end[2]);
	return bearing?.kind === 'limestone-sandstone' || bearing?.kind === 'bedrock';
}

function readBorehole(
	spec: Borehole,
	survey: Survey,
	obstacles: readonly SubsurfaceObstacle[],
	{ margin, clearanceM }: RouteClearance
) {
	const { start, end } = spec;
	const terrainZ = survey.terrain.sampleTerrainHeight(start[0], start[1]);
	if (start[0] !== end[0] || start[1] !== end[1] || start[2] !== terrainZ || start[2] <= end[2])
		return;
	if (!hasRockToe(spec, survey) || !readClearSegment(start, end, obstacles, margin, clearanceM))
		return;
	if (
		hasProbeSpacing(spec, obstacles) &&
		readTerrainCorridorClearance(
			survey.terrain,
			start,
			end,
			'above',
			-defaults.surveyDepthM,
			spec.radiusM
		)
	)
		return [start, end];
}

function readMain(
	start: Vec3,
	end: Vec3,
	obstacles: readonly SubsurfaceObstacle[],
	clearance: RouteClearance,
	fits: (a: Vec3, b: Vec3) => boolean
) {
	return buildClearanceRoute(start, end, obstacles, {
		...clearance,
		horizontal: start[2] === end[2],
		acceptsSegment: fits,
		accepts: (point) => fits(point, point)
	});
}

function readRiser(
	{ start, end, mainEnd }: Riser,
	survey: Survey,
	obstacles: readonly SubsurfaceObstacle[],
	clearance: RouteClearance,
	fits: (a: Vec3, b: Vec3) => boolean
) {
	if (!isFiniteVector(mainEnd, 3) || (end[0] === mainEnd[0] && end[1] === mainEnd[1]))
		throw new RangeError('A service main must extend in plan from its riser');
	if (Math.hypot(end[0] - start[0], end[1] - start[1]) > defaults.clearanceEpsilonM)
		throw new RangeError('A service riser must be vertically aligned with its roof outlet');
	const { margin, clearanceM } = clearance;
	if (start[2] <= end[2] || !readClearSegment(start, end, obstacles, margin, clearanceM)) return;
	if (
		!readTerrainCorridorClearance(
			survey.terrain,
			start,
			end,
			'above',
			margin - defaults.surveyDepthM,
			margin
		)
	)
		return;
	const main = readMain(end, mainEnd, obstacles, clearance, fits);
	return main && [start, ...main];
}

export function readLinearRoute(
	spec: Exclude<UtilitySpec, { kind: 'cistern' }>,
	survey: Survey,
	obstacles: readonly SubsurfaceObstacle[],
	clearance: RouteClearance,
	fits: GroundFit
) {
	const { start, end, kind } = spec;
	if (!isFiniteVector(start, 3) || !isFiniteVector(end, 3))
		throw new RangeError('Invalid utility endpoints');
	if (kind === 'probe') return readBorehole(spec, survey, obstacles, clearance);
	const { margin } = clearance;
	const [min, max] =
		kind === 'tunnel'
			? /* Exact arithmetic: tunnel cover begins at its outer envelope. */ [
					0,
					defaults.surveyDepthM
				]
			: serviceDepthBandsM[spec.service];
	const accepts = (a: Vec3, b: Vec3) => fits(a, b, min + margin, max - margin);
	if (kind === 'riser') return readRiser(spec, survey, obstacles, clearance, accepts);
	return readMain(start, end, obstacles, clearance, accepts);
}
