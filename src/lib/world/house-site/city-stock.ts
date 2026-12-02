import { defaults } from '../../../config/house-site';
import type { CityColumn } from '../../domain/city-volume';
import { houseStyles, type HouseStyleName } from '../../domain/house-court';
import type { ParcelBlock, ParcelPlan } from '../../domain/parcels';
import { riverCityRecipe, type CityGrid, type CitySite } from '../city-site';
import { placeTownBlockHouses } from './block-houses';
import { readCityParkMask } from './park-mask';
import { createCityHouseRecipe } from './town-program';
import { createTownParcelSites } from './town-sites';

const styleOrder = Object.keys(houseStyles) as HouseStyleName[];
const firstStyle = 'memphis';

type BlockStock = ReturnType<typeof placeTownBlockHouses> & {
	style: HouseStyleName;
	block: ParcelBlock;
};

/** Places urban stock using the layout seed and shared park mask. Blocks are cached on demand
 * so the first view can build a study window before reading the authoritative settlement. */
export function createCityHouseStock(
	site: CitySite,
	layout: CityGrid,
	holdings: ParcelPlan,
	columns: ReadonlyMap<string, CityColumn>
) {
	const parkMask = readCityParkMask(holdings, site, layout.seed);
	const readParcelSite = createTownParcelSites(
		holdings,
		columns,
		layout.datumZ,
		([x, y]) => site.sampleGround(x, y).height,
		createCityHouseRecipe(site.recipe ?? riverCityRecipe)
	);
	const context = { parcelsByBlock: parkMask.parcelsByBlock, readParcelSite };
	const inputs = {
		seed: layout.seed,
		height: defaults.cityHouseHeightM,
		width: defaults.cityHouseWidthM,
		complexity: defaults.cityHouseComplexityRatio
	};
	const ordinals = new Map(holdings.blocks.map(({ id }, index) => [id, index]));
	const cache = new Map<string, BlockStock>();
	function readBlock(block: ParcelBlock): BlockStock {
		const cached = cache.get(block.id);
		if (cached) return cached;
		const index = ordinals.get(block.id);
		if (index === undefined) throw new RangeError('Unknown stock block ' + block.id);
		const style = styleOrder[(styleOrder.indexOf(firstStyle) + index) % styleOrder.length];
		const entry = {
			block,
			style,
			...placeTownBlockHouses(context, block, inputs, houseStyles[style])
		};
		cache.set(block.id, entry);
		return entry;
	}
	return {
		parkMask,
		seed: layout.seed,
		readBlock,
		readBuildings: () => holdings.blocks.flatMap((block) => readBlock(block).placed)
	};
}
