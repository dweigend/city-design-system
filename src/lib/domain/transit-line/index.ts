/** Module: Builds a level transit line with bearings and stations. */
import { defaults } from '../../../config/transit-line';
import type { Vec3 } from '../../core/geometry';
import { surveyAlignment, touchesObstacle } from './corridor';
import { railPiers } from './piers';
import { railStations } from './stations';
import type {
	LevelRailSurvey,
	StraightLevelRailSurvey,
	StraightTransitLine,
	TransitLine
} from './types';

export type {
	/** Candidate dry ground anchor with a caller-defined plan address. */
	RailAnchor,
	/** Ordered samples of a horizontal guideway, including both ends. */
	RailAlignment,
	/** An approach preference at one site. */
	RailCatchment,
	/** Numeric constraints can override the defaults. */
	RailConstraints,
	/** Ordered endpoints of a candidate straight corridor, in world XY meters. */
	RailCorridor,
	/** Ground survey at one XY point, with the top of water or terrain and signed dry clearance. */
	RailGround,
	/** Horizontal outline of an obstruction and its upper elevation. */
	RailObstacle,
	/** A bearing on the guideway and its dry ground foundation. */
	RailPier,
	/** A station identified by its catchment ID and docked toward an approach address. */
	RailStation,
	/** Survey inputs for caller-sampled level alignments. */
	LevelRailSurvey,
	/** Survey inputs and preferences. */
	StraightLevelRailSurvey,
	/** A level guideway whose centerline consists of a single straight segment. */
	StraightTransitLine,
	/** A level guideway with its sampled centerline, foundations and optional station sites. */
	TransitLine
} from './types';

/** Default design limits for the rail grade, radius and vertical clearance. */
export const railConstraints = Object.freeze({
	maximumGradeRatio: defaults.maximumGradeRatio,
	minimumRadiusM: defaults.minimumRadiusM,
	railClearanceM: defaults.railClearanceM,
	maximumUnsupportedSpanM: defaults.maximumUnsupportedSpanM,
	maximumEndOverhangM: defaults.maximumEndOverhangM
});

/** Creates a straight, level guideway, with grade 0 and infinite horizontal radius.
 * Rejects unsupported candidates, then ranks by wet runs, feasible docks and input order.
 * Terrain readings must be finite. Returns undefined if no corridor is feasible. */
export function createStraightLevelTransitLine(
	survey: StraightLevelRailSurvey
): StraightTransitLine | undefined {
	const line = createLevelTransitLine({ ...survey, alignments: survey.corridors });
	if (line) return { ...line, points: [line.points[0], line.points[1]] };
}

/** Surveys level centerlines in caller order. Uses the supplied samples for drawing, terrain
 * span bounds and bearing chainage. Throws RangeError for invalid samples or bounds. */
export function createLevelTransitLine(survey: LevelRailSurvey): TransitLine | undefined {
	const limits = { ...railConstraints, ...survey.constraints };
	if (
		!Object.values(limits).every(Number.isFinite) ||
		limits.maximumGradeRatio < 0 ||
		limits.minimumRadiusM <= 0 ||
		limits.railClearanceM <= 0 ||
		limits.maximumUnsupportedSpanM <= 0 ||
		limits.maximumEndOverhangM < 0 ||
		(limits.maximumViaductRiseM !== undefined && limits.maximumViaductRiseM <= 0) ||
		!Number.isFinite(survey.dockReachM) ||
		survey.dockReachM < 0
	)
		throw new RangeError('Invalid rail constraints');
	const levels = survey.levels;
	if (
		levels &&
		!(levels.spacingM > 0 && Number.isFinite(levels.spacingM) && Number.isFinite(levels.datumM))
	)
		throw new RangeError('Invalid rail level lattice');
	const readGround: LevelRailSurvey['readGround'] = (x, y) => {
		const ground = survey.readGround(x, y);
		if (!Number.isFinite(ground.heightM) || !Number.isFinite(ground.dryClearanceM))
			throw new RangeError(`Expected finite rail terrain at (${x}, ${y})`);
		return ground;
	};
	const checked = { ...survey, readGround };
	return survey.alignments
		.flatMap((points): TransitLine[] => {
			const surveyed = surveyAlignment(points, checked, limits.minimumRadiusM);
			if (!surveyed) return [];
			const { axis, wetRuns, heightM, lowM, radiusM } = surveyed;
			const clearM = heightM + limits.railClearanceM;
			const z = levels
				? levels.datumM + Math.ceil((clearM - levels.datumM) / levels.spacingM) * levels.spacingM
				: clearM;
			if (!Number.isFinite(z)) throw new RangeError('Expected a finite guideway elevation');
			const localViaduct = limits.maximumViaductRiseM !== undefined;
			const obstacles = checked.obstacles ?? [];
			if (
				limits.maximumViaductRiseM !== undefined &&
				(z - lowM > limits.maximumViaductRiseM ||
					points
						.slice(1)
						.some((end, i) =>
							obstacles.some(
								(obstacle) =>
									obstacle.topM + defaults.railDeckThicknessM >= z &&
									touchesObstacle(
										points[i],
										end,
										obstacle,
										defaults.railWidthM / 2 + defaults.railSideClearanceM
									)
							)
						))
			)
				return [];
			const bearings = railPiers(axis, checked, z, limits);

			if (!bearings) return [];
			const [first, second, ...rest] = points;
			return [
				{
					points: [[...first, z], [...second, z], ...rest.map((point): Vec3 => [...point, z])],
					piers: bearings.map(({ pier }) => pier),
					stations: railStations(axis, bearings, checked, localViaduct),
					wetRuns,
					lengthM: axis.lengthM,
					gradeRatio: /* Exact arithmetic: a level centerline has zero grade. */ 0,
					minimumRadiusM: radiusM
				}
			];
		})
		.sort((a, b) => a.wetRuns - b.wetRuns || b.stations.length - a.stations.length)[0];
}

/** Single-pier and station objects used by the rail projection and placement registry. */
export {
	/** Builds a rail pier between the supplied base and bearing, including any offset crosshead. */
	createRailPierObject,
	/** Builds a platform, paired shelters and their posts along a horizontal track direction. */
	createStationPlatformObject,
	/** Thickness of the guideway slab and its crossheads in meters. */
	railDeckThicknessM,
	/** Returns the length of a finite, nonzero XY track direction in meters. */
	trackDirectionLength,
	/** Schemas for editable pier radius and platform width in meters. */
	transitObjectParams
} from './objects';

/** Outside width of the physical rail guideway in meters. */
export const railGuidewayWidthM = defaults.railWidthM;

/** Reserved railway loading and clearance gauge above the guideway, in meters. */
export const railVehicleClearanceM = defaults.railVehicleClearanceM;
