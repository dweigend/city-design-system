import type { CityColumn } from '../../domain/city-volume';
import type { ParcelPlan } from '../../domain/parcels';
import type { ParcelSpaceRecipe, ParcelSpaceSite } from './parcel-space';

/** Indexes private holdings by permanent parcel ID. Returned sites use world-meter terrain and
 * the supplied common datum and subdivision recipe. Public and unknown holdings return undefined. */
export function createTownParcelSites(
	holdings: ParcelPlan,
	columns: ReadonlyMap<string, CityColumn>,
	datumZ: number,
	groundAt: NonNullable<ParcelSpaceSite['groundAt']>,
	recipe?: ParcelSpaceRecipe
) {
	const parcels = new Map(holdings.parcels.map((parcel) => [parcel.id, parcel]));
	const blocks = new Map(holdings.blocks.map((block) => [block.id, block]));
	const portals = new Map(holdings.portals.map((portal) => [portal.id, portal]));
	return (parcelId: string): ParcelSpaceSite | undefined => {
		const parcel = parcels.get(parcelId);
		if (!parcel || parcel.publicUse) return;
		const block = blocks.get(parcel.blockId);
		const portal = portals.get(parcel.portalId);
		if (block && portal) return { parcel, block, portal, columns, datumZ, groundAt, recipe };
	};
}
