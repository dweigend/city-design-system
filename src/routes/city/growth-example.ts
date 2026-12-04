import { resolveInput, type InputValues } from '../../lib/core/params';
import { cityStudyInputs } from '../../lib/scene/city-volume-projection';
import { createCitySite } from '../../lib/world/city-site';
import {
	advanceCityGrowth,
	createCityGrowth,
	defaultCityGrowthRecipe,
	readCitySnapshot,
	type CityGrowthRun
} from '../../lib/world/city-growth';

type Inputs = InputValues<typeof cityStudyInputs>;
type SiteControls = Pick<Inputs, 'seed' | 'city' | 'grid' | 'sinuosity' | 'relief' | 'runoff'>;

export function foundCity(overrides: Partial<SiteControls> = {}) {
	// Resolve the same defaults and bounds as the City inspector.
	const { seed, city, grid, sinuosity, relief, runoff } = resolveInput(cityStudyInputs, overrides);
	const site = createCitySite(undefined, { seed, sinuosity, relief, runoff });

	// The carrier and seed stay fixed while new events are recorded.
	const recipe = {
		...defaultCityGrowthRecipe,
		carrierSizeM: city,
		planFamily: grid,
		development: {}
	};
	return { site, run: createCityGrowth(site, recipe, seed) };
}

export function advanceCityExample(run: CityGrowthRun) {
	const next = advanceCityGrowth(run, run.throughYear + run.recipe.stepYears);
	// The previous event count is the index of the first new event.
	const frames = next.events
		.slice(run.events.length)
		.map((_, offset) =>
			readCitySnapshot(next, { kind: 'event', index: run.events.length + offset })
		);
	return { next, frames };
}

if (import.meta.main) {
	const { run } = foundCity();
	const { frames } = advanceCityExample(run);
	console.table(
		frames.map(({ year, eventCount, holdings }) => ({
			year,
			eventCount,
			holdings: holdings.length
		}))
	);
}
