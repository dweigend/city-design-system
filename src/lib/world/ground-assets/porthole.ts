import type { AssetEntry } from '../../core/asset-registry';
import { buildPorthole } from '../../domain/house-dress';
import type { AssetHost } from '../../core/asset-registry';

export const portholeAssetId = 'porthole';
export const domeApexMountTag = 'dome-apex';

export const portholeAsset: AssetEntry<Extract<AssetHost, { kind: 'ground' }>> = {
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
