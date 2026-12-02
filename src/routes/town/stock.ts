import { defaults } from '../../config/town-review';
import { move } from '../../lib/core/object';
import { distance, readVertexMean, type Vec3 } from '../../lib/core/geometry';
import { projectCityTerrain } from '../../lib/scene/city-volume-projection';
import { citySiteParams, cityWindow, riverCityRecipe } from '../../lib/world/city-site';
import { createCityHouseRecipe, createTownHouseStudy } from '../../lib/world/house-site';
import { readQuery } from '../architecture/query';
import { prepareTownSheet } from '../architecture/town';
import { createTownParks } from './parks';

export const townHouseSetup = readQuery(new URLSearchParams()).setup;

export function createTownStock(citySize: number | undefined, seed: number, frameCenter = false) {
	const study = createTownHouseStudy({ citySize });
	const { site, layout, holdings } = study;
	const terrain = projectCityTerrain(site, layout.grid, layout.plan);
	const bearing = -cityWindow(site, layout.plan).bearing;
	const translation = [...terrain.toLocal(0, 0), 0] as const;
	const toLocal = ([x, y, z]: Vec3): Vec3 => [...terrain.toLocal(x, y), z];
	const recipe = createCityHouseRecipe(site.recipe ?? riverCityRecipe);
	const byHeight = holdings.blocks.map((block) => {
		const members = block.memberCellIds.map((id) => study.columns.get(id));
		const levels = members.some((member) => member?.kind === 'center')
			? Math.min(...members.map((member) => member?.levels ?? 0))
			: 0;
		return { block, levels };
	});
	const peak =
		frameCenter && layout.citySize > citySiteParams.citySize.default
			? byHeight.reduce<(typeof byHeight)[number] | undefined>(
					(best, candidate) => (candidate.levels > (best?.levels ?? 0) ? candidate : best),
					undefined
				)?.block
			: undefined;
	const origin = peak && readVertexMean(peak.outline);
	const distanceToPeak = (block: (typeof holdings.blocks)[number]) =>
		origin ? distance(readVertexMean(block.outline), origin) : 0;
	const chosen = origin
		? holdings.blocks.filter((block) => distanceToPeak(block) <= defaults.grownCenterRadiusM)
		: holdings.blocks;
	const chosenIds = new Set(chosen.map(({ id }) => id));
	const town = {
		...study,
		terrain,
		local: (object: Parameters<typeof move>[0]) => move(object, translation, bearing),
		placement: { translation, radians: bearing },
		toLocal,
		readParcelSite(id: string) {
			const parcel = study.readParcelSite(id);
			return parcel && { ...parcel, recipe };
		},
		context() {
			return {
				chosen: holdings.blocks,
				drawables: [
					...terrain.drawables,
					...terrain.projectParcels({
						...holdings,
						blocks: chosen,
						parcels: holdings.parcels.filter(({ blockId }) => chosenIds.has(blockId))
					})
				]
			};
		}
	};
	const parkPlan = createTownParks(town);
	const sheet = prepareTownSheet(
		{ ...town, parcelsByBlock: parkPlan.parcelsByBlock },
		'all',
		{ ...townHouseSetup, seed },
		'mixed',
		chosenIds
	);
	const frames = peak
		? {
				block: peak,
				quarter: [...chosen].sort((a, b) => distanceToPeak(a) - distanceToPeak(b)).slice(0, 3)
			}
		: {
				block: town.blocks.block,
				quarter: [town.blocks.block, town.blocks.neighbour, town.blocks.merged]
			};
	return { town, parkPlan, sheet, frames };
}
