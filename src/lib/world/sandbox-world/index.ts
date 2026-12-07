/** Module: Resolves sandbox addresses against a fixed city and builds registry placements. */
import { UnknownAssetError, type Placement } from '../../core/asset-registry';
import { isFiniteVector } from '../../core/geometry';
import { resolveParams } from '../../core/params';
import { readWorldReference, type ReferenceResolution } from '../../core/ref';
import { createPolygonIndex } from '../../core/polygon-index';
import type { CityColumn } from '../../domain/city-volume';
import { createWalkwayObject } from '../../domain/movement-network';
import type { ParcelPlan } from '../../domain/parcels';
import { planEdges, type PlanEdge } from '../../domain/terrain-grid';
import {
	createSandboxDocument,
	restoreSandboxDocument,
	readHostReference,
	type SandboxPlacement,
	type PlacementOverrides,
	type StockEdit,
	SandboxDataError,
	UnavailableHostError
} from '../../domain/sandbox-document';
import {
	buildAsset,
	listAssets,
	createRegisteredHouseObject,
	upgradeHouseAssetId,
	readAsset,
	validateAssetHost,
	type CityAssetHost,
	type HostAddress
} from '../asset-registry';
import { readCityMovement, type CommittedBridgeDecks } from '../city-movement';
import {
	createCityVerticalRecipe,
	readDimensionedCityHoldings,
	readCityParcels,
	riverCityRecipe,
	type CityGrid,
	type CitySite,
	type ParcelSpaceSite
} from '../city-site';
import type { SandboxHouseRecipe } from './recipe';
import { readEditedHouseBuild } from './columns';
import type { HouseNeighborFace } from '../house';
import { readHousePart, readSandboxStorey, resolveSandboxHouse } from './house';
import { readSandboxIdentity } from './identity';
import { readSandboxPlanSave } from './dispatch';
import {
	connectionAsset,
	connectionHost,
	createHouseConnections,
	readConnectionParcel
} from './connections';

export {
	/** Selects the address generator from the historical world ID tuple. */
	readSandboxPlanSave,
	/** Constructs and replays the selected generator in isolation. Publish the result after it returns. */
	readDispatchedSandbox
} from './dispatch';
/** Address generator revisions supported by the sandbox save dispatcher. */
export type { CityPlanRevision } from './dispatch';

export {
	/** Occupied interval at a fine-cell address. */
	type OccupiedCell,
	/** A sandbox house and its addressed city cell space. */
	type PlacedSandboxHouse,
	/** A built sandbox house or its garden reason. */
	type SandboxHouseResult,
	/** Reads the occupied Town uses sorted by storey. */
	readStoreyProgram
} from './house';
export {
	/** Selects sizing, subdivision and semantic uses of a sandbox house. */
	type SandboxHouseRecipe,
	/** The default Town's mixed storey schedule and use program. */
	townHouseRecipe
} from './recipe';

/** Maintains active objects by placement ID. */
export { createPlacementCache } from './cache';
/** Applies a placement's fine-cell overrides to its native display geometry. */
export { readEditedHouseBuild } from './columns';
/** A well-formed address cannot host a placement in the current snapshot. */
export { UnavailableHostError };

type TopologyHostKind = Exclude<HostAddress['kind'], 'ground'>;

type CityReferenceValue =
	| ReturnType<typeof readCityParcels>['parcels' | 'portals' | 'lanes' | 'blocks'][number]
	| CityGrid['selectedCrossings'][number]
	| PlanEdge
	| CityGrid['plan']['cells' | 'vertices'][number]
	| ReturnType<typeof readCityMovement>['network']['nodes' | 'edges'][number]
	| NonNullable<ReturnType<typeof readSandboxStorey>>
	| NonNullable<ReturnType<typeof readHousePart>>;

function referenceOwner(key: string): string | undefined {
	try {
		const tuple: unknown = JSON.parse(key);
		return Array.isArray(tuple) && typeof tuple[0] === 'string' ? tuple[0] : undefined;
	} catch {
		return undefined;
	}
}

function byId<T extends { id: string }>(items: readonly T[]) {
	return new Map(items.map((item) => [item.id, item]));
}

function snapshotColumns(columns: ReadonlyMap<string, CityColumn>) {
	const snapshot = new Map<string, CityColumn>();
	for (const [id, column] of columns) {
		const corners = column.corners.map(({ position: [x, y, z], ...corner }) =>
			Object.freeze({ ...corner, position: Object.freeze([x, y, z] as const) })
		);
		snapshot.set(
			id,
			Object.freeze({
				...column,
				corners: Object.freeze(corners),
				neighbors: Object.freeze([...column.neighbors])
			})
		);
	}
	return snapshot;
}

/** Optional snapshot overrides for dated parcels, ground landmarks and committed bridge decks. */
export type SandboxWorldOverrides = Readonly<{
	holdings?: ParcelPlan;
	allowGroundHosts?: boolean;
	committedBridges?: CommittedBridgeDecks;
}>;

/** Indexes the supplied city's private parcels and ground movement edges.
 * Detaches the column inputs and derives the save identity from the layout and terrain. Supply a stable revision for a custom
 * terrain sampler. Give snapshots of the same custom terrain a common ID to allow replay across revisions. */
export function createSandboxWorld(
	site: CitySite,
	layout: CityGrid,
	columns: ReadonlyMap<string, CityColumn>,
	customTerrainRevision?: string,
	customTerrainId?: string,
	houseRecipe?: SandboxHouseRecipe,
	overrides?: SandboxWorldOverrides
) {
	const cityVertical = site.recipe ?? riverCityRecipe;
	const vertical = houseRecipe?.vertical
		? createCityVerticalRecipe({
				...houseRecipe.vertical,
				levelHeightM: houseRecipe.vertical.levelHeightM ?? cityVertical.levelHeightM
			})
		: cityVertical;
	if (vertical.levelHeightM !== cityVertical.levelHeightM)
		throw new RangeError('House and city coarse level spacing must agree');
	if ((houseRecipe?.storeyProgram || houseRecipe?.subgridCatalog) && !houseRecipe.key?.trim())
		throw new RangeError('A custom house program or subgrid catalog needs a stable recipe key');
	const recipe = Object.freeze({
		...houseRecipe,
		vertical,
		subgridOptions: houseRecipe?.subgridOptions && Object.freeze({ ...houseRecipe.subgridOptions })
	});
	for (const [key, column] of columns) {
		if (key !== column.planCellId || column.planScope !== layout.growth.planScope)
			throw new RangeError('City column belongs to a different plan');
	}
	const columnSnapshot = snapshotColumns(columns);
	const baseHoldings = readCityParcels(site, layout);
	const holdings: ParcelPlan & Pick<typeof baseHoldings, 'mainLanes'> = overrides?.holdings
		? Object.freeze({ ...overrides.holdings, mainLanes: baseHoldings.mainLanes })
		: baseHoldings;
	const allowGroundHosts = overrides?.allowGroundHosts ?? false;
	const polygons = createPolygonIndex(holdings.parcels, holdings.linearToleranceM);
	const holdingsById = byId(holdings.parcels);
	const blocks = byId(holdings.blocks);
	const portals = byId(holdings.portals);
	const groundAt: NonNullable<ParcelSpaceSite['groundAt']> = ([x, y]) =>
		site.sampleGround(x, y).height;
	function readParcelSite(id: string): ParcelSpaceSite | undefined {
		const parcel = holdingsById.get(id);
		if (!parcel || parcel.publicUse) return undefined;
		const block = blocks.get(parcel.blockId);
		const portal = portals.get(parcel.portalId);
		if (!block || !portal) return undefined;
		return {
			parcel,
			block,
			portal,
			columns: columnSnapshot,
			datumZ: layout.datumZ,
			groundAt,
			recipe
		};
	}
	const movement = readCityMovement(
		site,
		layout,
		[],
		undefined,
		undefined,
		undefined,
		overrides?.committedBridges,
		holdings.addresses ? holdings : undefined
	);
	if (holdings.addresses && holdings.portals.some(({ id }) => !movement.portalNodeIds.has(id)))
		throw new RangeError('A dimensioned parcel portal has no path to its lane');
	const edges = new Map(movement.network.edges.map((edge) => [edge.id, edge]));
	const { identity, unprogrammedWorldId } = readSandboxIdentity(
		site,
		layout,
		holdings,
		columnSnapshot,
		movement.network,
		recipe,
		customTerrainRevision,
		customTerrainId
	);
	const createDocument = (stock?: readonly StockEdit[]) =>
		createSandboxDocument(identity, prepare, {
			stock: stock?.map((edit) => ({ ...edit, assetId: upgradeHouseAssetId(edit.assetId) })),
			validate: validateOverrides
		});

	const hosts = new Map<TopologyHostKind, (id: string) => CityAssetHost | undefined>([
		[
			'parcel',
			(id) => {
				const parcelSite = readParcelSite(id);
				if (parcelSite) return { kind: 'parcel', parcel: parcelSite.parcel, site: parcelSite };
				if (!overrides?.holdings) return undefined;
				const parcel = holdingsById.get(id);
				return (
					parcel && {
						kind: 'parcel',
						parcel,
						groundAt: ([x, y]) => site.sampleGround(x, y).height
					}
				);
			}
		],
		[
			'graph-edge',
			(id) => {
				const edge = edges.get(id);
				return edge && { kind: 'graph-edge', id, points: edge.points, supports: edge.supports };
			}
		]
	]);

	function resolveHost(host: HostAddress): CityAssetHost {
		if (host.kind === 'ground') {
			if (allowGroundHosts && isFiniteVector(host.point, 3))
				return { kind: 'ground', point: host.point };
			throw new UnavailableHostError('Unavailable city host: ' + JSON.stringify(host));
		}
		const value = hosts.get(host.kind)?.(host.id);
		if (value) return value;
		throw new UnavailableHostError('Unavailable city host: ' + JSON.stringify(host));
	}

	function prepare(assetId: string, host: HostAddress, params: Placement['params']) {
		const definition = readAsset(assetId);
		if (definition.id !== assetId)
			throw new SandboxDataError('Expected the current asset ID: ' + definition.id);
		const parameters = resolveParams(definition.params, params);
		const parcelId = host.kind === 'graph-edge' ? readConnectionParcel(host.id) : undefined;
		if (parcelId !== undefined) {
			if (assetId === connectionAsset && connections.readLandingNode(parcelId)) return parameters;
			throw new UnavailableHostError('Unavailable house connection for parcel: ' + parcelId);
		}
		const resolved = resolveHost(host);
		try {
			validateAssetHost(assetId, resolved);
		} catch (cause) {
			throw new UnavailableHostError('Asset cannot use this host: ' + assetId, { cause });
		}
		return parameters;
	}

	function matchesPlacement({ host, hostReference, registryRevision }: SandboxPlacement) {
		const expected = readHostReference(identity, host);
		return (
			hostReference.v === expected.v &&
			hostReference.world === expected.world &&
			hostReference.kind === expected.kind &&
			hostReference.key === expected.key &&
			registryRevision === identity.registryRevision
		);
	}

	function validatePlacement(placement: SandboxPlacement) {
		if (!matchesPlacement(placement))
			throw new UnavailableHostError('Placement has an incompatible reference or registry');
	}

	function validateOverrides(placement: SandboxPlacement, checkCells: boolean) {
		const { assetId, cellOverrides, finishOverrides } = placement;
		if (!cellOverrides && !finishOverrides) return;
		if (readAsset(assetId).kind !== 'house')
			throw new SandboxDataError('House overrides require a house asset');
		if (!checkCells || !cellOverrides) return;
		try {
			const result = resolveHouse(placement);
			if (result?.status !== 'placed')
				throw new RangeError('Unbuildable parcel: ' + result?.reason);
		} catch (cause) {
			if (!(cause instanceof RangeError)) throw cause;
			throw new SandboxDataError('Invalid cell overrides: ' + cause.message, { cause });
		}
	}

	const houseCache = new WeakMap<SandboxPlacement, ReturnType<typeof resolveSandboxHouse>>();

	function resolveHouse(placement: SandboxPlacement, neighbors?: readonly HouseNeighborFace[]) {
		validatePlacement(placement);
		const { assetId, host } = placement;
		if (host.kind !== 'parcel' || readAsset(assetId).kind !== 'house') return undefined;
		const site = readParcelSite(host.id);
		if (!site) throw new UnavailableHostError('Unavailable house parcel: ' + host.id);
		const cached = !neighbors?.length && houseCache.get(placement);
		if (cached) return cached;
		const house = resolveSandboxHouse(
			placement,
			site,
			recipe,
			holdings.linearToleranceM,
			neighbors
		);
		if (!neighbors?.length) houseCache.set(placement, house);
		return house;
	}

	function resolveAvailableHouse(placement: SandboxPlacement) {
		if (
			placement.host.kind !== 'parcel' ||
			!matchesPlacement(placement) ||
			!readParcelSite(placement.host.id)
		)
			return undefined;
		try {
			return resolveHouse(placement);
		} catch (error) {
			if (error instanceof UnavailableHostError || error instanceof UnknownAssetError)
				return undefined;
			throw error;
		}
	}

	function readHouseReference(
		kind: 'storey' | 'house-part',
		key: string,
		document: ReturnType<typeof createDocument>
	): CityReferenceValue | undefined {
		const owner = referenceOwner(key);
		const prefix = 'house/';
		const id =
			kind === 'storey'
				? owner
				: owner?.startsWith(prefix)
					? owner.slice(prefix.length)
					: undefined;
		if (!id) return undefined;
		const placement = document.readPlacement({ kind: 'parcel', id });
		if (!placement) return undefined;
		const placed = resolveAvailableHouse(placement);
		if (placed?.status !== 'placed') return undefined;
		return kind === 'storey'
			? readSandboxStorey(placed, key)
			: readHousePart(
					placed.id,
					readEditedHouseBuild(placed, placement.cellOverrides),
					identity.id,
					key
				);
	}

	const connections = createHouseConnections(
		movement,
		holdingsById,
		polygons,
		resolveAvailableHouse,
		holdings.linearToleranceM
	);
	const addresses = new Map<string, ReadonlyMap<string, CityReferenceValue>>([
		['parcel', holdingsById],
		['portal', byId(holdings.portals)],
		['lane', byId(holdings.lanes)],
		['crossing', byId(layout.selectedCrossings)],
		['graph-node', byId(movement.network.nodes)],
		['graph-edge', edges],
		['bridge', byId(movement.network.edges.filter(({ kind }) => kind === 'bridge'))],
		['block', byId(holdings.blocks)],
		['plan-cell', byId(layout.plan.cells)],
		['plan-edge', byId(planEdges(layout.plan))],
		['shore-node', byId(layout.grid.vertices.filter(({ shore }) => shore !== undefined))],
		['plan-node', byId(layout.plan.vertices)]
	]);

	return Object.freeze({
		world: Object.freeze(identity),
		/** Creates an editable document with optional stock using this world's registry and snapshot. */
		createDocument,
		holdings,
		movement,
		polygons,
		/** Adds one undoable approach from the current house entrance to its frontage lane.
		 * Failed attempts leave the document and its redo history untouched. */
		placeHouseConnection(document: ReturnType<typeof createDocument>, parcelId: string) {
			const host = connectionHost(parcelId);
			const params = resolveParams(readAsset(connectionAsset).params, {});
			const approach = connections.readApproach(document, parcelId, params.width);
			if (approach.status !== 'available') return approach.status;
			if (document.readPlacement(host)) return 'already-connected';
			document.apply([{ kind: 'place', assetId: connectionAsset, host, params }]);
			return 'connected';
		},
		/** Reads the saved approach slot for a parcel, including a temporarily blocked approach. */
		readHouseConnectionPlacement(document: ReturnType<typeof createDocument>, parcelId: string) {
			return document.readPlacement(connectionHost(parcelId));
		},
		/** Identifies approach records, whose geometry depends on the active document. */
		isHouseConnection({ host }: SandboxPlacement): boolean {
			return host.kind === 'graph-edge' && readConnectionParcel(host.id) !== undefined;
		},
		/** Builds the unobstructed approaches in the active history state, in placement order. */
		buildHouseConnections(document: ReturnType<typeof createDocument>) {
			return connections
				.readActive(document)
				.map(({ placement, parcelId, from, to, link, width }) => ({
					placement,
					parcelId,
					object: createWalkwayObject({ id: link.id, points: [from.position, to.position] }, width)
				}));
		},
		/** Reads the ground graph with the current document's clear house approaches. */
		readMovementNetwork(document: ReturnType<typeof createDocument>) {
			return connections.readNetwork(document);
		},
		/** Resolves registry inputs. A parcel host gets its own map of immutable column records. */
		resolveHost(host: HostAddress): CityAssetHost {
			const resolved = resolveHost(host);
			if (resolved.kind === 'parcel' && 'site' in resolved)
				return { ...resolved, site: { ...resolved.site, columns: new Map(columnSnapshot) } };
			return resolved;
		},
		/** Offers the registry assets that accept the given host kind. */
		listAssets: (kind: HostAddress['kind']) =>
			kind === 'ground'
				? allowGroundHosts
					? listAssets().filter(({ hostKinds }) => hostKinds.includes(kind))
					: []
				: hosts.has(kind)
					? listAssets().filter(({ hostKinds }) => hostKinds.includes(kind))
					: [],
		/** Resolves terrain addresses against the world and building addresses against a document. */
		resolveReference(
			input: unknown,
			document?: ReturnType<typeof createDocument>
		): ReferenceResolution<CityReferenceValue> {
			const reference = readWorldReference(input);
			if (!reference) return { status: 'invalid-reference' };
			if (reference.world !== identity.id) return { status: 'different-world' };
			if (reference.kind === 'storey' || reference.kind === 'house-part') {
				if (
					document &&
					(document.world.id !== identity.id || document.world.planScope !== identity.planScope)
				)
					return { status: 'different-world' };
				if (
					document &&
					(document.world.registryRevision !== identity.registryRevision ||
						document.world.topologyRevision !== identity.topologyRevision ||
						document.world.terrainRevision !== identity.terrainRevision)
				)
					return { status: 'missing' };
				const value = document && readHouseReference(reference.kind, reference.key, document);
				return value ? { status: 'resolved', value } : { status: 'missing' };
			}
			const index = addresses.get(reference.kind);
			if (!index) return { status: 'unsupported-kind' };
			const value = index.get(reference.key);
			return value ? { status: 'resolved', value } : { status: 'missing' };
		},
		/** Creates a placement edit with resolved parameters to preserve its defaults in saves. */
		place(
			assetId: string,
			host: HostAddress,
			params: Placement['params'] = {},
			overrides: PlacementOverrides = {}
		) {
			return {
				...overrides,
				kind: 'place',
				assetId: upgradeHouseAssetId(assetId),
				host,
				params: prepare(upgradeHouseAssetId(assetId), host, params)
			} as const;
		},
		/** Resolves a city house's occupancy before contextual object building. Graph-edge assets
		 * have no house occupancy. A valid city address may return a named garden result. */
		resolveHouse,
		/** Builds a placed object against the fixed city via the registry. */
		build(placement: SandboxPlacement) {
			validatePlacement(placement);
			const { assetId, host, params, seed } = placement;
			const house = resolveHouse(placement);
			if (house?.status === 'unbuildable')
				throw new RangeError('Unbuildable parcel: ' + house.reason);
			if (house)
				return createRegisteredHouseObject(
					house.id,
					readEditedHouseBuild(house, placement.cellOverrides)
				);
			return buildAsset(assetId, resolveHost(host), params, seed);
		},
		/** Restores a same-plan document, retaining unavailable hosts as orphans. The sandbox can
		 * opt into updating addresses from its earlier world without the house program. */
		restore(json: string, { allowUnprogrammedHouses = false } = {}) {
			const save = readSandboxPlanSave(json);
			if (
				holdings.addresses &&
				(save.world.planScope !== identity.planScope ||
					save.world.topologyRevision !== identity.topologyRevision ||
					save.world.terrainRevision !== identity.terrainRevision)
			)
				throw new SandboxDataError('This document belongs to a different world snapshot');
			return restoreSandboxDocument(
				json,
				identity,
				prepare,
				['city-assets/2', 'city-assets/3', 'city-assets/4'],
				validateOverrides,
				allowUnprogrammedHouses ? unprogrammedWorldId : undefined,
				upgradeHouseAssetId
			);
		}
	});
}

/** Builds a revision-three sandbox from an accepted parcel plan and its exact ground network. */
export function createDimensionedSandboxWorld(
	site: CitySite,
	layout: CityGrid,
	columns: ReadonlyMap<string, CityColumn>,
	options: Readonly<{
		height?: number;
		complexity?: number;
		terrainRevision?: string;
		terrainId?: string;
		houseRecipe?: SandboxHouseRecipe;
	}> = {}
) {
	const { height, complexity, terrainRevision, terrainId, houseRecipe } = options;
	const profile = {
		...(height === undefined ? {} : { height }),
		...(complexity === undefined ? {} : { complexity })
	};
	const result = readDimensionedCityHoldings(
		site,
		layout,
		Object.keys(profile).length ? profile : undefined
	);
	if (result.status === 'rejected') return result;
	return {
		status: 'ready' as const,
		coverage: result.coverage,
		snapshot: createSandboxWorld(site, layout, columns, terrainRevision, terrainId, houseRecipe, {
			holdings: result.holdings
		})
	};
}
