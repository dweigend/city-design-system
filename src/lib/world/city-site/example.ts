import {
	cityParcelBudget,
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityPublicCrossing
} from './index';

export function example() {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	return { ...layout, districts: readCityDistricts(site, layout) };
}

/** A public bridge reaches the river from a small city with no built opposite landing. */
export function publicCrossingExample() {
	const site = createCitySite();
	const layout = readCityGrid(
		site,
		citySiteParams.citySize.default,
		'organic',
		undefined,
		cityParcelBudget.default
	);
	return readCityPublicCrossing(site, layout);
}
