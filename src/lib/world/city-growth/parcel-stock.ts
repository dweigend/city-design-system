import { cityParcelHouseConfig } from '../../../config/city-site';
import { required } from '../../core/invariant';
import { Random } from '../../core/random';
import type { CityColumn } from '../../domain/city-volume';
import type { ParcelBlock, ParcelPlan } from '../../domain/parcels';
import { placeParcelHouseAsset } from '../asset-registry';
import {
	createTownParcelSites,
	readCityParkMask,
	riverCityRecipe,
	type CityGrid,
	type CitySite,
	type ParcelSpaceSite
} from '../city-site';
import { styleIds, type HouseStructure, type StyleId } from '../house';

type Registered = ReturnType<typeof placeParcelHouseAsset>;
type Placed = Extract<Registered, { status: 'placed' }>;

/** A city-assets/5 house build and its addresses in the terrain and storey plan. */
export type PlacedParcelHouse = Placed & Readonly<{ groundZ: number }>;

/** Build result for a private city holding, including named garden reasons. */
export type ParcelHouseResult = PlacedParcelHouse | Exclude<Registered, Placed>;

/** Resolves a registered city house once against its city address.
 * The layout seed is keyed by parcel ID. Heights and the optional terrain sampler are in meters. */
export function placeParcelStock(
	site: ParcelSpaceSite,
	style: StyleId,
	params: Readonly<Record<string, number>>,
	seed: number,
	fillProfile?: boolean,
	structure: HouseStructure = 'stack'
): ParcelHouseResult {
	const result = placeParcelHouseAsset(
		'house/courtyard-' + style,
		site,
		params,
		Random.create({ seed }).derive(site.parcel.id).seed,
		[],
		{
			fillProfile,
			...(structure !== 'stack' && { edit: (document) => ({ ...document, structure }) })
		}
	);
	if (result.status !== 'placed') return result;
	return Object.freeze({ ...result, groundZ: result.terrain.low });
}

const firstStyle: StyleId = 'memphis';
const inputs = {
	height: cityParcelHouseConfig.stockHouseHeightM,
	width: cityParcelHouseConfig.stockHouseWidthM,
	complexity: cityParcelHouseConfig.stockHouseComplexityRatio
};

/** Lazily builds each requested stock block against the shared park mask and vertical schedule.
 * Reads use canonical parcel order. Blocks retain their built references by default. A caller
 * that caches a smaller derived result can release the detailed builds. */
export function createCityHouseStock(
	site: CitySite,
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: ReadonlyMap<string, CityColumn>,
	{
		structure = 'stack',
		retainBuildings = true
	}: Readonly<{
		structure?: HouseStructure;
		retainBuildings?: boolean;
	}> = {}
) {
	const parkMask = readCityParkMask(holdings, site, layout.seed);
	const readParcelSite = createTownParcelSites(
		holdings,
		columns,
		layout.datumZ,
		([x, y]) => site.sampleGround(x, y).height,
		{ vertical: site.recipe ?? riverCityRecipe, fillProfile: true }
	);
	const ordinals = new Map(holdings.blocks.map(({ id }, index) => [id, index]));
	function buildBlock(block: ParcelBlock) {
		const index = required(ordinals.get(block.id), 'stock block ' + block.id);
		const style = styleIds[(styleIds.indexOf(firstStyle) + index) % styleIds.length];
		const results = (parkMask.parcelsByBlock.get(block.id) ?? [])
			.filter(({ publicUse }) => !publicUse)
			.map(({ id }) =>
				placeParcelStock(
					required(readParcelSite(id), 'stock parcel ' + id),
					style,
					inputs,
					layout.seed,
					true,
					structure
				)
			);
		return {
			block,
			style,
			placed: results.filter((result) => result.status === 'placed'),
			unbuildable: results.filter((result) => result.status === 'unbuildable')
		};
	}
	const cache = new Map<string, ReturnType<typeof buildBlock>>();
	function readBlock(block: ParcelBlock) {
		const cached = cache.get(block.id);
		if (cached) return cached;
		const entry = buildBlock(block);
		if (retainBuildings) cache.set(block.id, entry);
		return entry;
	}
	return {
		parkMask,
		seed: layout.seed,
		readBlock,
		readBuildings: () => holdings.blocks.flatMap((block) => readBlock(block).placed)
	};
}
