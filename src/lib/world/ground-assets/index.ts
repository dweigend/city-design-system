/** Module: Defines the shared ground-mounted city assets, including roof dress attachments. */
import { createAssetRegistry, type AssetHost } from '../../core/asset-registry';
import { surfaceAssets, type SpecimenMaterials } from './plates';
import { portholeAsset } from './porthole';
import { sculptureAssets } from './sculptures';

type GroundHost = Extract<AssetHost, { kind: 'ground' }>;

export {
	/** Ground-mounted material samples in palette order. */
	surfaceAssets,
	/** Material family and role by geometry slot. */
	type SpecimenMaterials
};
export {
	/** Glazed roof attachment and its registry entry. */
	portholeAsset,
	/** Registry ID of the roof-mounted glazed porthole. */
	portholeAssetId,
	/** A ground asset that seats at the apex of a dome. */
	domeApexMountTag
} from './porthole';
export {
	/** Ground-mounted civic sculpture entries in registration order. */
	sculptureAssets
};
export {
	/** The requested ID has no ground-mounted definition. */
	UnknownAssetError,
	/** The resolved host is incompatible with the requested asset. */
	WrongAssetHostError
} from '../../core/asset-registry';

const registry = createAssetRegistry<GroundHost, SpecimenMaterials>([
	...surfaceAssets,
	...sculptureAssets,
	portholeAsset
]);

/** Reads the tags and parameter schema of a ground-mounted asset. */
export const readGroundAsset = registry.readAsset;
/** Builds a ground-mounted asset and its material metadata with the supplied world point and seed. */
export const buildGroundAsset = registry.buildAssetResult;
