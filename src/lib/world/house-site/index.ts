/** Module: Places houses on addressed city parcels. */

export {
	/** Places one seeded house in an addressed private parcel. */
	createParcelHouse,
	/** Builds a placed house. */
	createParcelHouseObject,
	/** Selects vertical sizing and the plan subdivision of a parcel house. */
	type ParcelHouseRecipe,
	/** A city parcel's occupied house or named reason why it remains garden. */
	type ParcelHouseResult,
	/** Parcel frontage, active columns, city datum, and optional metric terrain sampler. */
	type ParcelHouseSite,
	/** A private parcel house that fitted its frontage, ground and bay. */
	type PlacedParcelHouse
} from './parcel';
export {
	/** Places the private parcels of one town block using area-based scale. */
	createTownBlockHouses,
	/** Plans the houses and unbuildable parcels in one town block without deriving walls. */
	placeTownBlockHouses,
	/** Reads the occupied wall spans that lie on the parcel contour, in world meters. */
	readParcelHouseWalls
} from './block-houses';
/** Indexes the private parcels of a town for the shared house placement rule, including their addressed frontage, world-meter terrain sampler and area-based scale. */
export { createTownParcelSites } from './town-sites';
export {
	/** Reads three buildable examples from the default parcel plan at the requested valley relief. */
	createTownHouseStudy,
	/** The perimeter holding, its neighboring perimeter block, and the merged hall of the Town study. */
	type TownHouseBlock
} from './parcel-town';
export {
	/** Builds the city house recipe using the active profile and shared datum schedule. */
	createCityHouseRecipe,
	/** Builds the mixed-use town house recipe within the site's coarse spacing. */
	townHouseRecipe
} from './town-program';

export {
	/** Places a grounded spanning frame on parcel-house roofs or dedicated terrain piers. */
	createParcelHouseFrame,
	/** A world-meter frame baseline, placed houses, and the terrain under their bearings. */
	type ParcelFrameSpec
} from './parcel-frame';

export {
	/** Transfers occupied house storeys to the addressed seats of a structural lattice. */
	readHouseOccupancyLoads,
	/** Placed houses and the full set of coarse columns in their parcel block. */
	type HouseLoadBlock
} from './occupancy-loads';

// HE6: Remove these compatibility exports after the remaining consumers move to city-site and cell-space.
export {
	/** Creates a private parcel's terrain-clipped fine-cell and storey space. */
	createParcelSpace,
	/** Minimum area of existing land that takes a planted grove, in square meters. */
	minimumPlantingAreaM2,
	/** Reads the park and shore policy overlay over addressed holdings. */
	readCityParkMask,
	/** Reads the elevation of one boundary of the repeating city storey schedule. */
	readCityStoreyElevation,
	/** Reads closed fine cells contained in an addressed coarse bay and its model fill. */
	readFineCells,
	/** Reads the common coarse base and roof levels of parcel members. */
	readParcelStoreyWindow,
	/** A datum-addressed storey prism and its outward face loops. */
	type BayFineCell
} from '../city-site';
/** Intersects the common bay and sampled terrain with complete bands on the coarse datum. */
export { createParcelStoreySizing } from '../../domain/cell-space';

/** Places urban stock from the layout seed and shared park mask, with blocks cached on demand. */
export { createCityHouseStock } from './city-stock';
