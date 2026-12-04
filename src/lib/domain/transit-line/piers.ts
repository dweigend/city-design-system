import { defaults } from '../../../config/transit-line';
import type { Vec2 } from '../../core/geometry';
import { touchesObstacle, type Frame } from './corridor';
import type { RailConstraints, RailPier, LevelRailSurvey } from './types';

export type RailBearing = { stationM: number; pier: RailPier };

export function railPiers(
	axis: Frame,
	survey: LevelRailSurvey,
	heightM: number,
	{ maximumUnsupportedSpanM, maximumEndOverhangM, maximumViaductRiseM }: RailConstraints
): RailBearing[] | undefined {
	const { pierIntervalM, pierDryClearanceM, pierSearchM, surveyStepM } = defaults;
	const intervals = Math.ceil(axis.lengthM / pierIntervalM);
	const anchors = (survey.anchors ?? []).flatMap(({ id, point }) => {
		const [station, offset] = axis.locate(point);
		if (station < 0 || station > axis.lengthM || Math.abs(offset) > pierSearchM) return [];
		const ground = survey.readGround(...point);
		return ground.dryClearanceM < pierDryClearanceM || ground.heightM >= heightM
			? []
			: [{ id, point, station, offset, ground }];
	});
	const clearsBuilding = (base: Vec2, top: Vec2) =>
		maximumViaductRiseM === undefined ||
		!(survey.obstacles ?? []).some((obstacle) =>
			touchesObstacle(base, top, obstacle, defaults.railPierRadiusM + defaults.railSideClearanceM)
		);
	const used = new Set<string>();
	const bearings: RailBearing[] = [];
	for (let i = 0; i <= intervals; i++) {
		const station = (i * axis.lengthM) / intervals;
		const point = axis.at(station);
		const existing = anchors
			.filter(
				(anchor) =>
					!used.has(anchor.id) &&
					Math.abs(anchor.station - station) <= pierIntervalM / 2 &&
					clearsBuilding(anchor.point, axis.at(anchor.station))
			)
			.sort(
				(a, b) =>
					Math.hypot(a.station - station, a.offset) - Math.hypot(b.station - station, b.offset) ||
					(a.id < b.id ? -1 : 1)
			)[0];
		if (existing) {
			used.add(existing.id);
			bearings.push({
				stationM: existing.station,
				pier: {
					top: [...axis.at(existing.station), heightM],
					base: [...existing.point, existing.ground.heightM],
					anchorId: existing.id
				}
			});
		} else {
			const candidates: Vec2[] = [point];
			for (
				let offset = surveyStepM;
				maximumViaductRiseM === undefined && offset <= pierSearchM;
				offset += surveyStepM
			)
				candidates.push(axis.at(station, offset), axis.at(station, -offset));
			for (const base of candidates) {
				if (survey.requiresAnchor?.(base) || !clearsBuilding(base, point)) continue;
				const ground = survey.readGround(...base);
				if (ground.dryClearanceM < pierDryClearanceM || ground.heightM >= heightM) continue;
				bearings.push({
					stationM: station,
					pier: { top: [...point, heightM], base: [...base, ground.heightM] }
				});
				break;
			}
		}
	}
	const stations = bearings.map(({ stationM }) => stationM).sort((a, b) => a - b);
	const first = stations[0];
	const last = stations.at(-1);
	if (
		first === undefined ||
		last === undefined ||
		first > maximumEndOverhangM ||
		axis.lengthM - last > maximumEndOverhangM ||
		stations.some((station, i) => i > 0 && station - stations[i - 1] > maximumUnsupportedSpanM)
	)
		return undefined;
	return bearings;
}
