import { UnknownAssetError, type AssetEntry } from '../../core/asset-registry';
import { bounds, measurePolygon, size, type Vec2, type Vec3 } from '../../core/geometry';
import { PlaceableObject, type Anchor, type Part } from '../../core/object';
import { createBlockInputs, defineParams, resolveParams } from '../../core/params';
import {
	createSubgridSpace,
	readFrontageSegments,
	readStoreyElevation,
	type CellSpace
} from '../../domain/cell-space';
import { buildSquareBar } from '../../domain/house-dress';
import { memberSections } from '../../domain/structure';
import { readParcelSpace, type ParcelSpaceSite } from '../city-site';
import {
	buildHouse,
	createHouseBuildContext,
	createHouseDocument,
	type DressSurface,
	type HouseBuild,
	type HouseNeighborFace,
	type StyleId,
	styleIds
} from '../house';
import type { CityAssetHost } from './hosts';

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

function readSitePose(ring: readonly Vec2[], space: CellSpace) {
	const [[a, b] = [ring[0], ring[1]]] = readFrontageSegments(space);
	const rotate = Math.atan2(b[1] - a[1], b[0] - a[0]);
	const at = measurePolygon(ring).centroid ?? a;
	const cos = Math.cos(rotate);
	const sin = Math.sin(rotate);
	const footprint = ring.map(([x, y]): Vec2 => {
		const dx = x - at[0];
		const dy = y - at[1];
		return [dx * cos + dy * sin, dy * cos - dx * sin];
	});
	return { kind: 'polygon', at, rotate, footprint } as const;
}

function createRegisteredHouse(
	assetId: string,
	ring: readonly Vec2[],
	space: CellSpace,
	overrides: Readonly<Record<string, number>>,
	seed: number,
	neighborFaces: readonly HouseNeighborFace[],
	fillProfile = false
) {
	const style = stylesByAssetId.get(upgradeHouseAssetId(assetId));
	if (!style) throw new UnknownAssetError('No courtyard house style for ' + assetId);
	const inputs = resolveParams(params, overrides);
	const cap = readStoreyElevation(space, space.storeyCount) - space.baseZ;
	const height = fillProfile ? cap : Math.min(inputs.height, cap);
	const levelHeightM = space.storeyHeightM ?? cap / space.storeyCount;
	const document = createHouseDocument({
		seed,
		settings: { ...inputs, height, style, site: readSitePose(ring, space) }
	});
	const scene = { version: 'scene/1', seed, highestHouseNumber: 1, houses: [document] } as const;
	const context = createHouseBuildContext(scene, document.id, {
		sizing: {
			datumZ: space.baseZ,
			levelHeightM,
			...(fillProfile && { storeys: space.storeyCount, maxLevels: space.storeyCount })
		}
	});
	return { document, build: buildHouse(document, { ...context, neighborFaces }) };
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
	options: Readonly<{ fillProfile?: boolean }> = {}
) {
	const { parcel, portal } = site;
	const prepared = readParcelSpace(site);
	if (!prepared.space)
		return { status: 'unbuildable', parcel, portal, reason: prepared.reason } as const;
	const { space, ring, terrain, datumIndex } = prepared;
	const result = createRegisteredHouse(
		assetId,
		ring,
		space,
		params,
		seed,
		neighborFaces,
		options.fillProfile
	);
	if (!result.build.geometry.bodies.length)
		return { status: 'unbuildable', parcel, portal, reason: 'no-built-cells' } as const;
	return { status: 'placed', parcel, portal, space, terrain, datumIndex, ...result } as const;
}

function polygonPart(id: string, slot: string, faces: readonly (readonly Vec3[])[]): Part[] {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const ring of faces) {
		const last = ring.at(-1);
		const points =
			last && ring[0].every((value, axis) => value === last[axis]) ? ring.slice(0, -1) : ring;
		if (points.length < 3) continue;
		const start = positions.length / 3;
		for (const point of points) positions.push(...point);
		for (let i = 1; i < points.length - 1; i++) indices.push(start, start + i, start + i + 1);
	}
	return indices.length ? [{ id, slot, shape: { kind: 'mesh', positions, indices } }] : [];
}

/** Publishes a registered house's slot geometry as a detached placeable object. */
export function createRegisteredHouseObject(
	id: string,
	{ geometry }: HouseBuild,
	anchors: readonly Anchor[] = []
): PlaceableObject {
	const { bodies, shells, spans, frameBars, structureBars, dress } = geometry;
	const surfaces = (
		layer: string,
		entries: readonly Pick<DressSurface, 'id' | 'slot' | 'faces'>[]
	) => entries.flatMap(({ id, slot, faces }) => polygonPart(`${layer}/${id}`, slot, faces));
	const bars = (layer: string, entries: typeof frameBars) =>
		entries.flatMap(({ id, from, to, role }) =>
			polygonPart(
				`${layer}/${id}`,
				layer,
				buildSquareBar(
					from,
					to,
					memberSections[layer === 'structure' && role !== 'brace' ? 'heavy' : 'light'].widthM
				)
			)
		);
	const parts = [
		...bodies.flatMap(({ id, slot, polygonalFaces }) =>
			polygonPart(`bodies/${id}`, slot, polygonalFaces)
		),
		...surfaces('shells', shells),
		...surfaces('spans', spans),
		...bars('frame', frameBars),
		...bars('structure', structureBars),
		...surfaces('roofs', dress.roofs),
		...surfaces('rims', dress.rims),
		...surfaces('canopies', dress.canopies),
		...surfaces('openings', dress.openings),
		...surfaces('plantings', dress.plantings)
	];
	const extent = bounds(
		parts.flatMap(({ shape }) => {
			if (shape.kind !== 'mesh') return [];
			const points: Vec3[] = [];
			for (let i = 0; i < shape.positions.length; i += 3)
				points.push([shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]]);
			return points;
		})
	);
	const [width, depth] = extent ? size(extent) : [0, 0];
	return PlaceableObject.create({
		id,
		parts,
		slots: [...new Set(parts.map(({ slot }) => slot))],
		footprint: { width, depth },
		anchors
	});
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
