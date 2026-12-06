import { defaults } from '../../../config/subsurface';
import type { Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { validateSubsurfaceBounds } from './clearance';
import { readAxisBounds, readFootprint, type SubsurfaceObstacle } from './obstacle-shapes';
import { readPrismOverlap } from './prism-overlap';
import { readTerrainCorridorClearance } from './terrain-clearance';
import { readLinearRoute } from './utility-routing';
import { readUtilitySweep } from './utility-sweep';
import { serviceDepthBandsM, type GroundFit, type Survey, type UtilitySpec } from './utility-types';

type UtilityGround = Survey | ((a: Vec3, b: Vec3, roofOffsetM: number) => boolean);
const grade = /* Exact arithmetic: an open surface has zero additional cover. */ 0;
const linearKinds = new Set(['pipe', 'tunnel', 'riser', 'probe']);

function readSurvey(datumZ: number, ground?: UtilityGround): Survey {
	if (ground && typeof ground !== 'function') return ground;
	return { terrain: { sampleTerrainHeight: () => datumZ, readTerrainBreaks: () => [] } };
}

function buildCistern(
	spec: Extract<UtilitySpec, { kind: 'cistern' }>,
	obstacles: readonly SubsurfaceObstacle[],
	clearanceM: number,
	fits: GroundFit
) {
	validateSubsurfaceBounds(spec.bounds);
	const { min, max } = spec.bounds;
	const { ring } = readFootprint(spec.bounds);
	const roof = ring.map(([x, y]): Vec3 => [x, y, max[2]]);
	const floor = ring.map(([x, y]): Vec3 => [x, y, min[2]]);
	const clearance = roof.every((a, i) =>
		fits(a, roof[(i + 1) % roof.length], clearanceM, defaults.surveyDepthM)
	);
	const withinSurvey = floor.every((a, i) =>
		fits(a, floor[(i + 1) % floor.length], clearanceM, defaults.surveyDepthM)
	);
	if (
		!clearance ||
		!withinSurvey ||
		obstacles.some((work) => readPrismOverlap(spec.bounds, work, clearanceM))
	)
		throw new RangeError(`Cistern obstructed: ${spec.address}`);
	const occupied: SubsurfaceObstacle[] = [
		{ id: spec.address, bounds: spec.bounds, footprint: ring, clearanceM }
	];
	return { ...spec, clearanceM, route: [], obstacles: occupied };
}

function readServiceClearance(spec: UtilitySpec) {
	const clearanceM = spec.clearanceM ?? defaults.serviceClearanceM;
	if (!Number.isFinite(clearanceM) || clearanceM < 0)
		throw new RangeError('Invalid utility clearance');
	if (typeof spec.address !== 'string' || !spec.address.trim())
		throw new RangeError('Expected a utility address');
	if (!Object.hasOwn(serviceDepthBandsM, spec.service))
		throw new RangeError('Invalid utility service');
	return clearanceM;
}

export function buildSubsurfaceUtility(
	spec: UtilitySpec,
	datumZ: number,
	obstacles: readonly SubsurfaceObstacle[],
	ground?: UtilityGround
) {
	const clearanceM = readServiceClearance(spec);
	const survey = readSurvey(datumZ, ground);
	const halfWidthM = spec.kind === 'cistern' ? grade : spec.radiusM + clearanceM;
	const fits = (a: Vec3, b: Vec3, minDepthM: number, maxDepthM: number) =>
		(typeof ground === 'function'
			? ground(a, b, minDepthM)
			: readTerrainCorridorClearance(survey.terrain, a, b, 'below', minDepthM, halfWidthM)) &&
		readTerrainCorridorClearance(survey.terrain, a, b, 'above', -maxDepthM, halfWidthM);
	if (spec.kind === 'cistern') return buildCistern(spec, obstacles, clearanceM, fits);
	if (!Number.isFinite(spec.radiusM) || spec.radiusM <= 0)
		throw new RangeError('Invalid utility radius');
	if (!linearKinds.has(spec.kind) || (spec.kind === 'probe' && spec.service !== 'energy'))
		throw new RangeError('Invalid linear utility kind or service');
	const route = readLinearRoute(
		spec,
		survey,
		obstacles,
		{ margin: spec.radiusM + clearanceM, clearanceM },
		fits
	);
	if (!route)
		throw new RangeError(`Utility obstructed or outside the surveyed depth band: ${spec.address}`);
	const { shape: sweep, rings } = readUtilitySweep(route, spec.radiusM);
	const occupied = route.slice(1).map((end, index): SubsurfaceObstacle => {
		const axis = {
			start: route[index],
			end,
			radiusM: spec.radiusM,
			...(spec.kind === 'probe' && { probe: true as const })
		};
		return {
			id: encodeKey([spec.address, String(index)]),
			bounds: readAxisBounds(axis),
			axis,
			clearanceM,
			cutRings: [rings[index], rings[index + 1]]
		};
	});
	return { ...spec, clearanceM, route, obstacles: occupied, sweep };
}
