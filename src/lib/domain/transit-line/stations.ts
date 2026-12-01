import { defaults } from '../../../config/transit-line';
import type { Frame } from './corridor';
import type { RailBearing } from './piers';
import type { RailStation, LevelRailSurvey } from './types';

export function railStations(
	axis: Frame,
	piers: readonly RailBearing[],
	survey: LevelRailSurvey
): RailStation[] {
	const bearings = piers.filter(
		({ stationM }) =>
			stationM >= defaults.stationMarginM && stationM <= axis.lengthM - defaults.stationMarginM
	);
	return (survey.catchments ?? []).flatMap(({ id, approaches }) => {
		const pairs = approaches.flatMap((approach) => {
			const [stationM, offsetM] = axis.locate(approach.point);
			if (
				Math.abs(offsetM) > survey.dockReachM ||
				stationM < -survey.dockReachM ||
				stationM > axis.lengthM + survey.dockReachM ||
				survey.readGround(...approach.point).dryClearanceM <= 0
			)
				return [];
			return bearings.flatMap(({ pier, stationM }) => {
				const [x, y] = pier.top;
				const distanceM = Math.hypot(approach.point[0] - x, approach.point[1] - y);
				return distanceM <= survey.dockReachM ? [{ approach, pier, stationM, distanceM }] : [];
			});
		});
		pairs.sort(
			(a, b) =>
				a.distanceM - b.distanceM ||
				(a.approach.id < b.approach.id ? -1 : Number(a.approach.id > b.approach.id)) ||
				a.stationM - b.stationM
		);
		const best = pairs.find(
			({ approach, pier }) => survey.acceptsApproach?.(approach, pier.top) ?? true
		);
		return best
			? [
					{
						id,
						approachId: best.approach.id,
						stationM: best.stationM,
						position: best.pier.top,
						base: best.pier.base
					}
				]
			: [];
	});
}
