import {
	createCityRailSurvey,
	readCityCrossingHeads,
	readCityMovement,
	readCityRail
} from '../../lib/world/city-movement';
import type { BaseCity } from './base-city';

/** Surveys the lanes, crossings and rail access shared by the Paths and Supply chapters. */
export function readBaseCityNetwork(base: BaseCity) {
	const { site, layout, columns } = base;
	const occupied = base.houses.flatMap(({ roofs }) =>
		roofs.map(({ footprint, topZ }) => ({ outline: footprint, topM: topZ }))
	);
	const heads = readCityCrossingHeads(layout);
	const rail = readCityRail(
		site,
		layout,
		columns,
		createCityRailSurvey(site, layout, heads),
		occupied
	);
	const movement = readCityMovement(site, layout, columns, rail, occupied);
	return { movement, rail };
}
