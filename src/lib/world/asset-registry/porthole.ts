import type { AssetEntry } from '../../core/asset-registry';
import { buildPorthole } from '../../domain/house-dress';
import type { CityAssetHost } from './hosts';

export const portholeAssetId = 'porthole';
export const domeApexMountTag = 'dome-apex';

export const portholeAsset: AssetEntry<CityAssetHost> = {
	id: portholeAssetId,
	kind: 'house-dress',
	tags: ['roof', 'glazing', domeApexMountTag],
	params: {},
	hostKinds: ['ground'],
	build(host) {
		if (host.kind !== 'ground') throw new RangeError('Expected a porthole mounting point');
		return buildPorthole(host.point);
	}
};
