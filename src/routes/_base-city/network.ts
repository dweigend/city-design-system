import {
	createLocalCityRailSurvey,
	readCityMovement,
	readCityRail
} from '../../lib/world/city-movement';
import { readCityPublicCrossing } from '../../lib/world/city-site';
import type { BaseCity } from './base-city';

/** Surveys the lanes, crossings and rail access shared by the Paths and Supply chapters. */
export function readBaseCityNetwork(base: BaseCity) {
	const { site, layout, columns } = base;
	const occupied = base.houses.flatMap(({ roofs }) =>
		roofs.map(({ footprint, topZ }) => ({ outline: footprint, topM: topZ }))
	);
	const rail = readCityRail(
		site,
		layout,
		columns,
		createLocalCityRailSurvey(site, layout),
		occupied
	);
	const movement = readCityMovement(
		site,
		layout,
		columns,
		rail,
		occupied,
		readCityPublicCrossing(site, layout)
	);
	return { movement, rail };
}
