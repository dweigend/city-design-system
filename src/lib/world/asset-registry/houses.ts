import { UnknownAssetError, type AssetEntry } from '../../core/asset-registry';
import { createSubgridSpace } from '../../domain/cell-space';
import {
	createHouseCourt,
	createHouseObject,
	houseStyles,
	type HouseStyle
} from '../../domain/house-court';
import { houseInputSchema, type HouseInputs } from '../../domain/massing';

import { createParcelHouse, createParcelHouseObject, type ParcelHouseSite } from '../house-site';
import type { CityAssetHost } from './hosts';

const houseId = ({ id }: HouseStyle) => `house/court-${id}`;
const stylesByAssetId = new Map(Object.values(houseStyles).map((style) => [houseId(style), style]));

// Standalone court assets replay saved seeds against the original ordered choices.
const courtReplayStyles: Readonly<Partial<Record<string, HouseStyle>>> = {
	memphis: {
		...houseStyles.memphis,
		fill: { ...houseStyles.memphis.fill, types: ['block', 'round', 'block', 'chamfer'] },
		roof: { ...houseStyles.memphis.roof, shapes: ['flat', 'wedge', 'cone', 'dome', 'flat'] },
		slots: {
			...houseStyles.memphis.slots,
			body: ['body-main', 'body-main', 'body-second', 'body-main'],
			roof: ['roof', 'body-second', 'roof']
		}
	},
	archigram: {
		...houseStyles.archigram,
		slots: {
			...houseStyles.archigram.slots,
			capsule: ['capsule', 'capsule', 'capsule-accent', 'capsule']
		}
	}
};

/** Places a registered court-house style on a resolved city parcel. Returns occupancy and
 * site geometry so a caller can derive party-wall contacts before building the object. */
export function placeParcelHouseAsset(assetId: string, site: ParcelHouseSite, inputs: HouseInputs) {
	const style = stylesByAssetId.get(assetId);
	if (!style) throw new UnknownAssetError('No parcel house style for ' + assetId);
	return createParcelHouse(site, inputs, style);
}

function courtHouse(style: HouseStyle): AssetEntry<CityAssetHost> {
	return {
		id: houseId(style),
		kind: 'house',
		tags: ['court', style.id],
		params: houseInputSchema,
		hostKinds: ['parcel', 'cell-space'],
		validateHost(host) {
			if ('groundAt' in host) throw new RangeError('A house needs a structural parcel');
		},
		build(host, params, seed) {
			if (host.kind === 'parcel' && 'site' in host) {
				if (host.site.parcel.id !== host.parcel.id)
					throw new RangeError('Expected the site of the addressed parcel');
				const placed = placeParcelHouseAsset(houseId(style), host.site, { ...params, seed });
				if (placed.status === 'unbuildable')
					throw new RangeError('Unbuildable parcel: ' + placed.reason);
				return createParcelHouseObject(placed, 'full');
			}
			const space =
				host.kind === 'parcel' && !('groundAt' in host)
					? createSubgridSpace(
							host.parcel,
							host.subgridId ?? 'corner-quad',
							host.subgridOptions,
							host.subgridCatalog
						)
					: host.kind === 'cell-space'
						? host.space
						: undefined;
			if (!space) throw new RangeError('Court houses require a parcel or a cell-space');
			const replayStyle = courtReplayStyles[style.id] ?? style;
			const house = createHouseCourt(space, { ...params, seed }, replayStyle);
			return createHouseObject(space, house, 'full', replayStyle);
		}
	};
}

export const courtHouses = Object.values(houseStyles).map(courtHouse);
