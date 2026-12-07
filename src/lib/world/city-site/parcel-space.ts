import { distance, type Vec2 } from '../../core/geometry';
import type { Catalog } from '../../core/catalog';
import {
	createCellSpaceStoreys,
	createParcelStoreySizing,
	createSubgridSpace,
	minimumParcelEdgeM,
	parcelEdgeId,
	type CellSpace,
	type CellSubgridGenerator,
	type CellSubgridOptions,
	type ParcelCorner
} from '../../domain/cell-space';
import { readLevelIndex, type CityColumn } from '../../domain/city-volume';
import type { AddressedParcel, ParcelBlock, ParcelPortal } from '../../domain/parcels';
import { readParcelContactEdges, parcelGroundRange } from './parcel-ground';
import {
	createCityVerticalRecipe,
	riverCityRecipe,
	type CityVerticalRecipe,
	type CityVerticalRecipeInput
} from './recipe';
import { readParcelStoreyWindow } from './vertical';

/** Vertical sizing and plan subdivision for a private parcel. */
export type ParcelSpaceRecipe = Readonly<{
	vertical?: CityVerticalRecipeInput;
	/** Use the common member base as the lowest eligible coarse level. */
	fillProfile?: boolean;
	subgridId?: string;
	subgridOptions?: CellSubgridOptions;
	subgridCatalog?: Catalog<CellSubgridGenerator>;
}>;

/** Private parcel and directed frontage, with member columns, the city datum and optional terrain. */
export type ParcelSpaceSite = Readonly<{
	parcel: AddressedParcel;
	portal: ParcelPortal;
	block: ParcelBlock;
	columns: ReadonlyMap<string, CityColumn>;
	datumZ: number;
	groundAt?: (point: Vec2) => number;
	recipe?: ParcelSpaceRecipe;
}>;

/** A parcel space and its terrain or the reason no complete band fits. */
export type ParcelSpaceResult =
	| Readonly<{ reason: 'no-common-bay' | 'no-full-storey'; space?: never }>
	| Readonly<{
			reason?: never;
			space: CellSpace;
			baseLevel: number;
			ring: readonly Vec2[];
			edge: number;
			terrain: Readonly<{ low: number; high: number }>;
			/** Profile datum used by stock programs or the original bay datum for other placements. */
			datumIndex: number;
	  }>;

function frontageCorners(parcel: AddressedParcel, [from, to]: ParcelPortal['side']) {
	const start = parcel.corners.findIndex(({ id }) => id === from);
	if (start < 0 || parcel.corners[(start + 1) % parcel.corners.length].id !== to)
		throw new RangeError('The portal does not address a parcel side ' + parcel.portalId);
	const ordered = [...parcel.corners.slice(start), ...parcel.corners.slice(0, start)];
	const corners: ParcelCorner[] = [];
	for (const corner of ordered) {
		const previous = corners.at(-1);
		if (!previous || distance(previous.position, corner.position) >= minimumParcelEdgeM)
			corners.push(corner);
	}
	while (
		corners.length > 1 &&
		distance(corners[0].position, corners[corners.length - 1].position) < minimumParcelEdgeM
	)
		corners.pop();
	return corners;
}

function readParcelMembers(
	parcel: AddressedParcel,
	portal: ParcelPortal,
	block: ParcelBlock,
	columns: ReadonlyMap<string, CityColumn>
): CityColumn[] {
	if (parcel.publicUse) throw new RangeError('A public holding cannot take a house');
	if (parcel.blockId !== block.id || portal.parcelId !== parcel.id || portal.id !== parcel.portalId)
		throw new RangeError('Parcel, block and portal must belong to the same holding');
	return block.memberCellIds.map((id) => {
		const column = columns.get(id);
		if (!column) throw new RangeError('Missing house block member ' + id);
		return column;
	});
}

function createParcelBay(
	{
		parcel,
		portal,
		block,
		recipe,
		datumZ
	}: Pick<ParcelSpaceSite, 'parcel' | 'portal' | 'block' | 'recipe' | 'datumZ'>,
	vertical: CityVerticalRecipe,
	{ baseLevel, roofLevel }: ReturnType<typeof readParcelStoreyWindow>
) {
	const corners = parcel.dimensioned
		? parcel.dimensioned.frontage.buildableFootprint.map((position): ParcelCorner => ({
				id: JSON.stringify([parcel.id, 'footprint', position]),
				position
			}))
		: frontageCorners(parcel, portal.side);
	const ring = corners.map(({ position }) => position);
	// Exact arithmetic: the ring starts with the directed frontage.
	const edge = /* Exact arithmetic: first parcel side is the entrance edge. */ 0;
	const edgeId = (i: number) => parcelEdgeId(corners[i].id, corners[(i + 1) % corners.length].id);
	const sizing = createParcelStoreySizing(vertical, datumZ, baseLevel, roofLevel);
	if (sizing.status === 'empty') return { reason: sizing.reason, bay: undefined } as const;
	const bay = createSubgridSpace(
		{
			id: parcel.id,
			corners,
			frontage: [edgeId(edge)],
			courtEdges: readParcelContactEdges(ring, block.publicGround.court)
				.filter((i) => i !== edge)
				.map(edgeId),
			...sizing
		},
		recipe?.subgridId ?? 'frontage-strip',
		recipe?.subgridOptions,
		recipe?.subgridCatalog
	);
	return { bay, sizing, ring, edge };
}

function readParcelTerrain(
	groundAt: ParcelSpaceSite['groundAt'],
	bay: CellSpace,
	parcel: AddressedParcel,
	members: readonly CityColumn[],
	baseZ: number
): Readonly<{ low: number; high: number }> {
	if (groundAt) return parcelGroundRange(bay, parcel.outline, groundAt);
	return {
		low: Math.min(...members.flatMap(({ corners }) => corners.map(({ position }) => position[2]))),
		high: baseZ
	};
}

function readTerrainBaseLevel(
	baseLevel: number,
	datumZ: number,
	groundZ: number,
	levelHeightM: number,
	recipe: ParcelSpaceRecipe | undefined
): number {
	// Specimen and persisted parcel houses use the existing terrain-based plinth datum.
	return recipe?.fillProfile
		? baseLevel
		: Math.min(baseLevel, Math.floor(readLevelIndex(datumZ, groundZ, levelHeightM)));
}

/** Reads a parcel's terrain-clipped subdivision and datum, or the reason it is empty. */
export function readParcelSpace({
	parcel,
	portal,
	block,
	columns,
	datumZ,
	groundAt,
	recipe
}: ParcelSpaceSite): ParcelSpaceResult {
	const members = readParcelMembers(parcel, portal, block, columns);
	const vertical = recipe?.vertical ? createCityVerticalRecipe(recipe.vertical) : riverCityRecipe;
	const { levelHeightM } = vertical;
	const storeyWindow = readParcelStoreyWindow(members, datumZ, levelHeightM);
	const { baseLevel, roofLevel } = storeyWindow;
	if (!(roofLevel > baseLevel)) return { reason: 'no-common-bay' } as const;

	const subdivision = createParcelBay(
		{ parcel, portal, block, recipe, datumZ },
		vertical,
		storeyWindow
	);
	if (!subdivision.bay) return { reason: subdivision.reason };
	const { bay, sizing, ring, edge } = subdivision;
	const terrain = readParcelTerrain(groundAt, bay, parcel, members, sizing.baseZ);
	const active = groundAt
		? createParcelStoreySizing(
				vertical,
				datumZ,
				readTerrainBaseLevel(baseLevel, datumZ, terrain.high, levelHeightM, recipe),
				roofLevel,
				terrain.high
			)
		: sizing;
	if (active.status === 'empty') return { reason: active.reason } as const;
	const space = groundAt ? createCellSpaceStoreys(bay, active) : bay;
	return {
		space,
		baseLevel,
		ring,
		edge,
		terrain,
		datumIndex: recipe?.fillProfile ? space.datumIndex : sizing.datumIndex
	};
}

/** Creates a private parcel's fine-cell and storey space. Returns undefined when no complete band fits. */
export function createParcelSpace<Site extends ParcelSpaceSite>(site: Site): CellSpace | undefined {
	return readParcelSpace(site).space;
}
