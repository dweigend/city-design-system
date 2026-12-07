import { createCityLattice } from '../../domain/city-volume';
import {
	cityParcelBudget,
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityPublicCrossing,
	readFineCells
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

/** Reads the mixed-height fine cells of two adjacent canonical bays at a fixed datum. */
export function fineCellsExample() {
	const corners = [
		{ id: 'a', position: [0, 0, 10] },
		{ id: 'b', position: [10, 0, 10] },
		{ id: 'c', position: [10, 10, 10] },
		{ id: 'd', position: [0, 10, 10] },
		{ id: 'e', position: [20, 0, 10] },
		{ id: 'f', position: [20, 10, 10] }
	] as const;
	const [westSouth, seamSouth, seamNorth, westNorth, eastSouth, eastNorth] = corners;
	const lattice = createCityLattice(
		[
			{
				planCellId: 'west',
				corners: [westSouth, seamSouth, seamNorth, westNorth],
				neighbors: [null, 'east', null, null],
				levels: 2
			},
			{
				planCellId: 'east',
				corners: [seamSouth, eastSouth, eastNorth, seamNorth],
				neighbors: [null, null, null, 'west'],
				levels: 2
			}
		],
		10,
		'box'
	);
	const recipe = { storeyHeightsM: [3, 4] };
	return {
		lattice,
		west: readFineCells(lattice, 'west/level/0', 'fine-example', recipe),
		east: readFineCells(lattice, 'east/level/0', 'fine-example', recipe)
	};
}
