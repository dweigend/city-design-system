import { Random } from '../../core/random';
import type { StoreyProgram } from '../../domain/cell-space';
import { readHouseScale } from '../../domain/house-dress';
import type { AddressedParcel, ParcelBlock, ParcelPortal } from '../../domain/parcels';
import { readParcelContactEdges } from './parcel-ground';

const profiles: readonly (readonly StoreyProgram['use'][])[] = [
	['public', 'workshop', 'office'],
	['office', 'housing'],
	['city-farm', 'greenhouse']
];

/** Selects a seed-independent use profile keyed to the parcel ID. The supplied datum index
 * anchors the retained storey. Higher storeys are additions and repeat the last use. */
export function createTownStoreyProgram(parcelId: string, baseDatumIndex: number) {
	const random = Random.create({
		seed: /* Exact arithmetic: parcel programs are seed-independent. */ 0
	})
		.derive(parcelId)
		.derive('storey-program');
	const profile = profiles[Math.floor(random.number() * profiles.length)];
	return (datumIndex: number): StoreyProgram => {
		const band = Math.max(0, datumIndex - baseDatumIndex);
		return {
			phase: band === 0 ? 'retained' : 'addition',
			use: profile[Math.min(band, profile.length - 1)]
		};
	};
}

/** Reads the parcel scale and any contact with net ground beyond its directed frontage.
 * Storeys is the maximum occupied height in storeys, supplied by the fitted house. */
export function readParcelHouseFeatures(
	parcel: Pick<AddressedParcel, 'corners' | 'areaM2'>,
	portal: Pick<ParcelPortal, 'side'>,
	block: Pick<ParcelBlock, 'netGround'>,
	storeys: number
) {
	const ring = parcel.corners.map(({ position }) => position);
	const frontage = parcel.corners.findIndex(({ id }) => id === portal.side[0]);
	return {
		large: readHouseScale(parcel.areaM2) === 'large',
		corner: readParcelContactEdges(ring, block.netGround).some((edge) => edge !== frontage),
		storeys
	};
}
