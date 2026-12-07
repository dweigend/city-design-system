import { defaults } from '../../config/town-review';
import { move } from '../../lib/core/object';
import { distance, readVertexMean, type Vec3 } from '../../lib/core/geometry';
import { projectCityTerrain } from '../../lib/scene/city-volume-projection';
import { citySiteParams, cityWindow, readParcelContactEdges } from '../../lib/world/city-site';
import { createCityHouseStock } from '../../lib/world/city-growth';
import { readHouseScale } from '../../lib/domain/house-dress';
import { Random } from '../../lib/core/random';
import {
	blockTriangleBudget,
	houseUseColors,
	projectHouseBuild,
	readHouseSalience
} from '../../lib/scene/house-projection';
import { shareBlockBudget } from '../../lib/scene/sandbox-interaction';
import { readDrawableTriangleCount } from '../../lib/scene/surface';
import { createTownHouseStudy } from './study';
import { createTownParks } from './parks';

const uses = [
	['public', 'workshop', 'office'],
	['office', 'housing'],
	['city-farm', 'greenhouse']
] as const;

export function createTownStock(citySize: number | undefined, seed?: number, frameCenter = false) {
	const study = createTownHouseStudy({ citySize, seed });
	const { site, layout, holdings } = study;
	const terrain = projectCityTerrain(site, layout.grid, layout.plan);
	const bearing = -cityWindow(site, layout.plan).bearing;
	const translation = [...terrain.toLocal(0, 0), 0] as const;
	const toLocal = ([x, y, z]: Vec3): Vec3 => [...terrain.toLocal(x, y), z];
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
		toLocal
	};
	const ground = [
		...terrain.drawables,
		...terrain.projectParcels({
			...holdings,
			blocks: chosen,
			parcels: holdings.parcels.filter(({ blockId }) => chosenIds.has(blockId))
		})
	];
	const stock = createCityHouseStock(site, layout, holdings, town.columns);
	const parkPlan = createTownParks(town, stock.parkMask);
	function readSheet(subject = chosen) {
		const blocks = subject.map(stock.readBlock);
		const houses = blocks.flatMap(({ block, placed }) =>
			placed.map((building) => ({ id: building.space.id, block, building }))
		);
		return {
			houses,
			unbuildable: blocks.flatMap(({ unbuildable }) => unbuildable),
			readDetails(cap: number, connected: ReadonlyMap<string, unknown>) {
				const eligible = houses.filter(({ id }) => !connected.has(id));
				const candidates = eligible.map(({ id, block, building }) => ({
					id,
					block: building.parcel.blockId,
					features: {
						storeys: building.build.figures.stories,
						large: readHouseScale(building.parcel.areaM2) === 'large',
						corner: readParcelContactEdges(building.parcel.outline, block.netGround).length > 1
					}
				}));
				const levels = readHouseSalience(candidates, stock.seed, cap);
				const selected = candidates.filter(({ id }) => levels.get(id) !== 'plain');
				const budgets = shareBlockBudget(selected, blockTriangleBudget);
				return eligible.flatMap(({ id, building }) => {
					const level = levels.get(id);
					if (!level || level === 'plain') return [];
					return [
						{
							id,
							build(this: void) {
								const { style, seed, slots } = building.document;
								const random = Random.create({ seed: 0 })
									.derive(building.parcel.id)
									.derive('storey-program');
								const profile = uses[Math.floor(random.number() * uses.length)];
								const colors = new Map<
									string,
									(typeof houseUseColors)[keyof typeof houseUseColors]
								>(
									building.build.geometry.bodies.map(({ id, bounds }) => {
										const band = Math.max(
											0,
											building.space.storeyElevationsM.findLastIndex((z) => z <= bounds.min[2])
										);
										return [id, houseUseColors[profile[Math.min(band, profile.length - 1)]]];
									})
								);
								const drawables = projectHouseBuild(building.build, {
									style,
									seed,
									slots,
									detail: level === 'near' || level === 'mid' ? level : 'far',
									placement: town.placement,
									claddingBudget: budgets.get(id)
								}).map((part) => {
									const [layer, body] = part.id.split('/');
									const useColor = layer === 'bodies' ? colors.get(body) : undefined;
									return {
										...part,
										id: JSON.stringify([id, part.id]),
										...(useColor && { useColor })
									};
								});
								const triangles = readDrawableTriangleCount(
									drawables.filter(({ id }) => id.includes('/cladding/'))
								);
								return { drawables, triangles };
							}
						}
					];
				});
			}
		};
	}
	const frames = peak
		? {
				block: peak,
				quarter: [...chosen].sort((a, b) => distanceToPeak(a) - distanceToPeak(b)).slice(0, 3)
			}
		: {
				block: town.blocks.block,
				quarter: [town.blocks.block, town.blocks.neighbour, town.blocks.merged]
			};
	return { town, parkPlan, readSheet, frames, stock, ground, chosen };
}
