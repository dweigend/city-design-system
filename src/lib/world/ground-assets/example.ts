import { buildGroundAsset, portholeAssetId } from './index';

/** Seats a glazed porthole at a fixed world point. */
export function example() {
	return buildGroundAsset(portholeAssetId, { kind: 'ground', point: [0, 0, 6] }, {}, 37);
}
