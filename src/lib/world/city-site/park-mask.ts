import { cityParkConfig } from '../../../config/city-site';
import type { AddressedParcel, ParcelPlan } from '../../domain/parcels';
import { Random } from '../../core/random';
import type { Vec2 } from '../../core/geometry';
import type { CitySite } from './types';

export const { minimumPlantingAreaM2 } = cityParkConfig;

/** Reserves existing private holdings for parks and shore greenery without editing the plan. */
export function readCityParkMask(
	holdings: ParcelPlan,
	site: CitySite,
	seed: number,
	excludedBlockIds?: ReadonlySet<string>
): {
	parkParcels: AddressedParcel[];
	shoreParcels: AddressedParcel[];
	greenBlocks: number;
	parcelsByBlock: Map<string, AddressedParcel[]>;
} {
	const { shoreReachM, shoreParkLimit, parksPerDistrict } = cityParkConfig;
	const parcelsByBlock = Map.groupBy(holdings.parcels, ({ blockId }) => blockId);
	const portals = new Map(holdings.portals.map((portal) => [portal.id, portal]));
	const random = Random.create({ seed }).derive('town-parks');
	const ordered = <T extends Pick<AddressedParcel, 'id'>>(items: readonly T[]) =>
		items
			.map((item) => ({ item, rank: random.derive(item.id).number() }))
			.sort(
				(a, b) => a.rank - b.rank || Number(a.item.id > b.item.id) - Number(a.item.id < b.item.id)
			)
			.map(({ item }) => item);

	const nearShore = new Set(
		holdings.lanes.filter(({ hierarchy }) => hierarchy.includes('promenade')).map(({ id }) => id)
	);
	const shore = holdings.parcels.flatMap((parcel) => {
		if (parcel.publicUse || parcel.areaM2 < minimumPlantingAreaM2) return [];
		const portal = portals.get(parcel.portalId);
		if (!portal) return [];
		const [a, b] = portal.points;
		// Exact arithmetic: evaluate the frontage midpoint as well as its ends.
		const midpoint: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const samples = [a, midpoint, b].map(([x, y]) => site.sampleGround(x, y));
		for (const { waterClearance } of samples) {
			if (!Number.isFinite(waterClearance)) {
				throw new RangeError('Sampled water clearance must be finite');
			}
		}
		const clearance = Math.min(...samples.map(({ waterClearance }) => waterClearance));
		return nearShore.has(portal.laneId) || clearance <= shoreReachM ? [{ parcel, clearance }] : [];
	});
	const frontages = [...Map.groupBy(shore, ({ parcel }) => parcel.blockId).values()].map(
		(fronts) => fronts.sort((a, b) => a.clearance - b.clearance)[0].parcel
	);
	const shoreParcels = ordered(frontages).slice(0, shoreParkLimit);
	const shorelineBlocks = new Set(frontages.map(({ blockId }) => blockId));

	const candidates = holdings.blocks.filter(({ id, plannedKind }) => {
		if (
			excludedBlockIds?.has(id) ||
			shorelineBlocks.has(id) ||
			plannedKind === 'hall' ||
			plannedKind === 'square'
		)
			return false;
		return parcelsByBlock
			.get(id)
			?.some(({ areaM2, publicUse }) => !publicUse && areaM2 >= minimumPlantingAreaM2);
	});
	const parkBlocks = [
		...Map.groupBy(candidates, ({ plannedKind }) => plannedKind).values()
	].flatMap((district) => ordered(district).slice(0, parksPerDistrict));
	const parkParcels = parkBlocks.flatMap(({ id }) =>
		(parcelsByBlock.get(id) ?? []).filter(({ publicUse }) => !publicUse)
	);

	const reserved = new Set([...shoreParcels, ...parkParcels].map(({ id }) => id));
	return {
		parkParcels,
		shoreParcels,
		greenBlocks: parkBlocks.length,
		parcelsByBlock: new Map(
			[...parcelsByBlock].map(([id, parcels]) => [
				id,
				parcels.filter((parcel) => !reserved.has(parcel.id))
			])
		)
	};
}
