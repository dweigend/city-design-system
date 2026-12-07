import { distance, measurePolygon, type Vec2 } from '../../lib/core/geometry';
import { required } from '../../lib/core/invariant';
import { readCityColumns } from '../../lib/domain/city-volume';
import type { ParcelBlock } from '../../lib/domain/parcels';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityParcels,
	readCitySeed
} from '../../lib/world/city-site';

/** Reads the Town's plan and three established framing subjects. */
export function createTownHouseStudy({
	citySize = citySiteParams.citySize.default,
	seed: requestedSeed,
	...terrain
}: Readonly<{ relief?: number; citySize?: number; seed?: number }> = {}) {
	const seed = readCitySeed(requestedSeed);
	const site = createCitySite(undefined, { ...terrain, seed });
	const layout = readCityGrid(site, citySize, undefined, seed);
	const holdings = readCityParcels(site, layout);
	const columns = new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, seed)).map((column) => [
			column.planCellId,
			column
		])
	);
	const parcelsByBlock = Map.groupBy(holdings.parcels, ({ blockId }) => blockId);
	const landing = layout.grid.vertices.find(
		({ id }) => id === layout.selectedCrossings[0]?.heads[0].nodeId
	);
	const target = landing ? ([landing.position[0], landing.position[1]] as const) : site.origin;
	const ordered = holdings.blocks
		.map((block) => {
			const centre = measurePolygon(block.outline).centroid;
			return { block, distance: centre ? distance(centre, target) : Infinity };
		})
		.sort((a, b) => a.distance - b.distance);
	const find = (predicate: (block: ParcelBlock) => boolean) =>
		required(ordered.find(({ block }) => predicate(block))?.block, 'town house block');
	const perimeter = ordered.filter(
		({ block: { id, plannedKind } }) =>
			plannedKind === 'block' &&
			Boolean(parcelsByBlock.get(id)?.some(({ publicUse }) => !publicUse))
	);
	const pair = perimeter
		.filter(({ block }) => block.courtFit === 'fit')
		.find(({ block }) =>
			perimeter.some(
				({ block: candidate }) =>
					candidate !== block && candidate.laneIds.some((lane) => block.laneIds.includes(lane))
			)
		);
	const block = required(pair?.block, 'perimeter block with a neighbouring town block');
	const lanes = new Set(block.laneIds);
	const centre = required(measurePolygon(block.outline).centroid, 'town block centre');
	const neighbour = required(
		perimeter
			.filter(
				({ block: candidate }) =>
					candidate !== block && candidate.laneIds.some((lane) => lanes.has(lane))
			)
			.map(({ block: candidate }) => ({
				candidate,
				distance: distance(measurePolygon(candidate.outline).centroid ?? target, centre)
			}))
			.sort((a, b) => a.distance - b.distance)[0]?.candidate,
		'neighbouring town block'
	);
	const blocks = {
		block,
		neighbour,
		merged: find(
			({ id, plannedKind, memberCellIds }) =>
				plannedKind === 'hall' && memberCellIds.length > 1 && parcelsByBlock.get(id)?.length === 1
		)
	};
	const groundAt = ([x, y]: Vec2) => site.sampleGround(x, y).height;
	return { site, layout, holdings, columns, blocks, groundAt };
}
