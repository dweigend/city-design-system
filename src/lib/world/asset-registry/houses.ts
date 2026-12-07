import { UnknownAssetError, type AssetEntry } from '../../core/asset-registry';
import { size, type Vec2 } from '../../core/geometry';
import { bounds, PlaceableObject, type Anchor } from '../../core/object';
import { createBlockInputs, defineParams, resolveParams } from '../../core/params';
import { createSubgridSpace, readStoreyElevation, type CellSpace } from '../../domain/cell-space';
import { readParcelSpace, type ParcelSpaceSite } from '../city-site';
import {
	buildHouse,
	createHousePolygonContext,
	createHouseDocument,
	readHouseGeometryParts,
	type HouseBuild,
	type HouseDocument,
	type HouseNeighborFace,
	type StyleId,
	styleIds
} from '../house';
import type { CityAssetHost } from './hosts';
import { prepareHouseColumns, type HouseColumn } from './house-columns';

const { height, width, complexity } = createBlockInputs();
const params = defineParams({
	height: { ...height, label: 'Nominal height' },
	width: { ...width, label: 'Frontage reach' },
	complexity
});
const houseId = (style: StyleId) => `house/courtyard-${style}`;
const stylesByAssetId = new Map(styleIds.map((style) => [houseId(style), style]));
const legacyHouseIds = new Map(styleIds.map((style) => [`house/court-${style}`, houseId(style)]));

/** Maps an older court asset ID to its courtyard typology and the same style. Other IDs pass through. */
export function upgradeHouseAssetId(assetId: string): string {
	return legacyHouseIds.get(assetId) ?? assetId;
}

type ParcelHouseOptions = Readonly<{
	fillProfile?: boolean;
	/** Applies addressed edits to the authored base before the house engine runs. */
	edit?: (
		document: HouseDocument,
		space: CellSpace,
		columns: ReadonlyMap<string, HouseColumn>
	) => HouseDocument;
}>;

function createRegisteredHouse(
	assetId: string,
	ring: readonly Vec2[],
	space: CellSpace,
	overrides: Readonly<Record<string, number>>,
	seed: number,
	neighborFaces: readonly HouseNeighborFace[],
	{ fillProfile = false, edit }: ParcelHouseOptions = {}
) {
	const style = stylesByAssetId.get(upgradeHouseAssetId(assetId));
	if (!style) throw new UnknownAssetError('No courtyard house style for ' + assetId);
	const inputs = resolveParams(params, overrides);
	const cap = readStoreyElevation(space, space.storeyCount) - space.baseZ;
	const height = fillProfile ? cap : Math.min(inputs.height, cap);
	const levelHeightM = space.storeyHeightM ?? cap / space.storeyCount;
	const plan = prepareHouseColumns(ring, space);
	const base = plan.author(
		createHouseDocument({ seed, settings: { ...inputs, height, style, site: plan.site } }),
		fillProfile
	);
	const document = edit?.(base.document, space, base.columns) ?? base.document;
	const context = createHousePolygonContext(
		document,
		{
			sizing: {
				datumZ: space.baseZ,
				levelHeightM,
				storeys: space.storeyCount,
				maxLevels: space.storeyCount
			}
		},
		neighborFaces
	);
	return { document, build: buildHouse(document, context) };
}

/** Resolves a registered courtyard house's fine cells and builds its house/1 document in world meters.
 * Full-profile stock fills the available bay height. The default uses the brush height.
 * A parcel without a complete storey or a fitted body returns a garden reason. */
export function placeParcelHouseAsset(
	assetId: string,
	site: ParcelSpaceSite,
	params: Readonly<Record<string, number>>,
	seed: number,
	neighborFaces: readonly HouseNeighborFace[] = [],
	options: ParcelHouseOptions = {}
) {
	const { parcel, portal } = site;
	const prepared = readParcelSpace(site);
	if (!prepared.space)
		return { status: 'unbuildable', parcel, portal, reason: prepared.reason } as const;
	const { space, ring, terrain, datumIndex } = prepared;
	const result = createRegisteredHouse(assetId, ring, space, params, seed, neighborFaces, options);
	if (!result.build.geometry.bodies.length)
		return { status: 'unbuildable', parcel, portal, reason: 'no-built-cells' } as const;
	return { status: 'placed', parcel, portal, space, terrain, datumIndex, ...result } as const;
}

/** Publishes a registered house's slot geometry as a detached placeable object. */
export function createRegisteredHouseObject(
	id: string,
	build: HouseBuild,
	anchors: readonly Anchor[] = []
): PlaceableObject {
	const parts = Array.from(readHouseGeometryParts(build), ({ id, slot, shape }) => ({
		id,
		slot,
		shape
	}));
	const slots = [...new Set(parts.map(({ slot }) => slot))];
	const object = { id, parts, slots, footprint: { width: 0, depth: 0 }, anchors };
	const [width, depth] = parts.length ? size(bounds(object)) : [0, 0];
	return PlaceableObject.create({ ...object, footprint: { width, depth } });
}

function courtHouse(style: StyleId): AssetEntry<CityAssetHost> {
	return {
		id: houseId(style),
		kind: 'house',
		tags: ['court', 'courtyard', style],
		params,
		hostKinds: ['parcel', 'cell-space'],
		validateHost(host) {
			if ('groundAt' in host) throw new RangeError('A house needs a structural parcel');
		},
		build(host, params, seed) {
			if (host.kind === 'parcel' && 'site' in host) {
				if (host.site.parcel.id !== host.parcel.id)
					throw new RangeError('Expected the site of the addressed parcel');
				const placed = placeParcelHouseAsset(houseId(style), host.site, params, seed);
				if (placed.status === 'unbuildable')
					throw new RangeError('Unbuildable parcel: ' + placed.reason);
				return createRegisteredHouseObject('house/' + placed.parcel.id, placed.build);
			}
			if (host.kind === 'parcel' && !('groundAt' in host)) {
				const space = createSubgridSpace(
					host.parcel,
					host.subgridId ?? 'corner-quad',
					host.subgridOptions,
					host.subgridCatalog
				);
				const ring = host.parcel.corners.map(({ position }) => position);
				return createRegisteredHouseObject(
					'house/' + space.id,
					createRegisteredHouse(houseId(style), ring, space, params, seed, []).build
				);
			}
			if (host.kind !== 'cell-space')
				throw new RangeError('Courtyard houses require a parcel or a cell-space');
			const { space } = host;
			const ring = readCellSpaceRing(space);
			return createRegisteredHouseObject(
				'house/' + space.id,
				createRegisteredHouse(houseId(style), ring, space, params, seed, []).build
			);
		}
	};
}

function readCellSpaceRing({ cells }: CellSpace): Vec2[] {
	const edges = new Map<string, { to: string; point: Vec2 }>();
	for (const { cornerIds, quad, sides } of cells)
		for (const [i, side] of sides.entries()) {
			if (side.neighbour !== null) continue;
			edges.set(cornerIds[i], { to: cornerIds[(i + 1) % cornerIds.length], point: quad[i] });
		}
	const start = edges.keys().next().value;
	const ring: Vec2[] = [];
	let next = start;
	do {
		const edge = next === undefined ? undefined : edges.get(next);
		if (!edge || ring.length >= edges.size)
			throw new RangeError('Unclosed house cell-space outline');
		ring.push(edge.point);
		next = edge.to;
	} while (next !== start);
	if (ring.length !== edges.size)
		throw new RangeError('Expected a single house cell-space outline');
	return ring;
}

export const courtHouses = styleIds.map(courtHouse);
