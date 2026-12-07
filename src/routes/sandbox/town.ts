import { defaults } from '../../config/sandbox-brush';
import { distance, measurePolygon, type Vec2, type Vec3 } from '../../lib/core/geometry';
import type { CellSpace } from '../../lib/domain/cell-space';
import type { Parcel } from '../../lib/domain/parcels';
import { readCityColumns } from '../../lib/domain/city-volume';
import {
	SandboxDataError,
	type createSandboxDocument,
	type SandboxPlacement
} from '../../lib/domain/sandbox-document';
import { blockTriangleBudget } from '../../lib/scene/house-projection';
import type { SurfaceLevel } from '../../lib/domain/material';
import { projectSketch } from '../../lib/scene/sketch';
import { createBuildQueue, readPreviewHeight } from '../../lib/scene/sandbox-interaction';
import { createSandboxProjection } from '../../lib/scene/sandbox-projection';
import type { Drawable, ModelTone } from '../../lib/scene/surface';
import type { StyleId } from '../../lib/world/house';
import { groveLawnLiftM } from '../../lib/world/asset-registry';
import {
	citySiteParams,
	createCitySite,
	createParcelSpace,
	readCityDistricts,
	readCityGrid,
	type CityGrid,
	type CitySite
} from '../../lib/world/city-site';
import {
	createDimensionedSandboxWorld,
	createPlacementCache,
	createSandboxWorld,
	readDispatchedSandbox,
	readSandboxPlanSave,
	readStoreyProgram,
	townHouseRecipe,
	type PlacedSandboxHouse,
	UnavailableHostError
} from '../../lib/world/sandbox-world';

const styleTones = {
	neutral: 'cream',
	memphis: 'pink',
	archigram: 'grey',
	organic: 'cork'
} as const satisfies Record<StyleId, ModelTone>;

const brushParams = {
	width: defaults.sandboxBrushWidthM,
	height: defaults.sandboxBrushHeightM,
	complexity: defaults.sandboxBrushComplexity
};

/** The cladding level a request is built at, with that level's share of the block budget. */
export type Detail = Readonly<{ level: SurfaceLevel; budget: number }>;

/** What the cache hands the build queue for one placement: everything a build needs, read at
 * commit time, and a pure build that runs later at any detail. */
export type PlacementRequest = Readonly<{
	placement: SandboxPlacement;
	parcel?: Parcel;
	salience?: Readonly<{ block: string; features: PlacedSandboxHouse['features'] }>;
	reason?: string;
	house?: PlacedSandboxHouse;
	program?: ReturnType<typeof readStoreyProgram>;
	build?: (detail: Detail) => readonly Drawable[];
}>;

type ProjectPlacement = (detail: Detail, placement: SandboxPlacement) => readonly Drawable[];
type TownRequest = PlacementRequest & Readonly<{ project?: ProjectPlacement }>;

function withPlacement(request: TownRequest, placement: SandboxPlacement): TownRequest {
	const { project } = request;
	return {
		...request,
		placement,
		...(project ? { build: (detail: Detail) => project(detail, placement) } : {})
	};
}

/** Uses the Architecture Town fixture as the opening subject of the editable city. */
export function createTownSandbox() {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	const world = createSandboxWorld(
		site,
		layout,
		readColumns(site, layout, layout.seed),
		undefined,
		undefined,
		townHouseRecipe(site.recipe)
	);
	const landing = layout.grid.vertices.find(
		({ id }) => id === layout.selectedCrossings[0]?.heads[0].nodeId
	);
	const target: Vec2 = landing ? [landing.position[0], landing.position[1]] : site.origin;
	const privateBlocks = new Set(
		world.holdings.parcels.filter(({ publicUse }) => !publicUse).map(({ blockId }) => blockId)
	);
	const perimeter = world.holdings.blocks.filter(
		({ id, plannedKind }) => plannedKind === 'block' && privateBlocks.has(id)
	);
	const block = perimeter
		.filter(
			(candidate) =>
				candidate.courtFit === 'fit' &&
				perimeter.some(
					(peer) =>
						peer !== candidate && peer.laneIds.some((lane) => candidate.laneIds.includes(lane))
				)
		)
		.map((block) => ({
			block,
			distance: distance(measurePolygon(block.outline).centroid ?? target, target)
		}))
		.sort((a, b) => a.distance - b.distance)[0]?.block;
	if (!block) throw new SandboxDataError('The town has no perimeter block with a public court');
	return townSandbox(site, layout, world, block.outline);
}

/** Rebuilds the generator named in a saved world before replacing the open projection. */
export function restoreTownSandbox(open: ReturnType<typeof createTownSandbox>, json: string) {
	const selected = readSandboxPlanSave(json);
	if (selected.world.id === open.world.world.id)
		return { town: open, document: open.world.restore(json) };
	if (
		selected.revision === 'city-plan/1' &&
		selected.variant === 'organic' &&
		selected.seed === citySiteParams.seed.default
	) {
		const town =
			open.world.world.id.startsWith('["city-plan/1",') && open.world.world.seed === selected.seed
				? open
				: createTownSandbox();
		return { town, document: town.world.restore(json, { allowUnprogrammedHouses: true }) };
	}
	const terrain: unknown = JSON.parse(selected.world.terrainRevision);
	if (
		!Array.isArray(terrain) ||
		terrain[0] !== 'valley' ||
		terrain[2] !== selected.seed ||
		!terrain[3] ||
		typeof terrain[3] !== 'object'
	)
		throw new SandboxDataError('This sandbox needs a saved valley recipe');
	const { relief, sinuosity, runoff } = terrain[3] as Record<string, unknown>;
	if (
		typeof relief !== 'number' ||
		typeof sinuosity !== 'number' ||
		typeof runoff !== 'number' ||
		![relief, sinuosity, runoff].every(Number.isFinite)
	)
		throw new SandboxDataError('Invalid saved valley recipe');
	const request = selected.dimensioned;
	const site = createCitySite(undefined, { seed: selected.seed, relief, sinuosity, runoff });
	const built: { layout?: CityGrid } = {};
	const { snapshot, document } = readDispatchedSandbox(json, () => {
		if (!request) {
			const found = readSavedSizeWorld(site, selected);
			built.layout = found.layout;
			return found.world;
		}
		const layout = readCityGrid(site, request.sizeM, selected.variant, selected.seed);
		built.layout = layout;
		const profile = { height: request.height, complexity: request.complexity };
		const next = createDimensionedSandboxWorld(
			site,
			layout,
			readColumns(site, layout, selected.seed, profile),
			{ ...profile, houseRecipe: request.programmed ? townHouseRecipe(site.recipe) : undefined }
		);
		if (next.status === 'rejected')
			throw new SandboxDataError(
				'Saved parcel plan failed qualification at block ' + next.failures[0]?.blockId
			);
		return next.snapshot;
	});
	const { layout } = built;
	if (!layout) throw new SandboxDataError('The saved city has no layout');
	const outline = snapshot.holdings.blocks[0]?.outline;
	if (!outline) throw new SandboxDataError('The saved city has no sandbox ground');
	return { town: townSandbox(site, layout, snapshot, outline), document };
}

function readColumns(
	site: CitySite,
	layout: CityGrid,
	seed: number,
	profile?: Readonly<{ height?: number; complexity?: number }>
) {
	return new Map(
		readCityColumns(layout.grid, readCityDistricts(site, layout, seed, profile)).map((column) => [
			column.planCellId,
			column
		])
	);
}

/** Selectable city sizes up to the restore limit in search order: the initial size first, then
 * ascending. Saves with a recorded size do not search. */
function candidateCitySizes() {
	const { default: initial, min, max, step } = citySiteParams.citySize;
	const limit = Math.min(max, defaults.sandboxRestoreCitySizeMaximumM);
	const sizes = [initial];
	for (let size = min; size <= limit; size += step) if (size !== initial) sizes.push(size);
	return sizes;
}

/** Saves before city-plan/3 do not record their city size. Plan scope, world ID and terrain do
 * not depend on it, so the first candidate checks them and the search compares only topology. */
function readSavedSizeWorld(site: CitySite, selected: ReturnType<typeof readSandboxPlanSave>) {
	const { world: saved, variant, seed } = selected;
	for (const size of candidateCitySizes()) {
		const layout = readCityGrid(site, size, variant, seed);
		const world = createSandboxWorld(site, layout, readColumns(site, layout, seed));
		if (
			world.world.id !== saved.id ||
			world.world.terrainRevision !== saved.terrainRevision ||
			(saved.planScope !== undefined && world.world.planScope !== saved.planScope)
		)
			break;
		if (world.world.topologyRevision === saved.topologyRevision) return { layout, world };
	}
	throw new SandboxDataError('This document belongs to a different world snapshot');
}

function townSandbox(
	site: CitySite,
	layout: CityGrid,
	world: ReturnType<typeof createSandboxWorld>,
	outline: readonly Vec2[]
) {
	const projection = createSandboxProjection(site, layout, world.holdings);
	const points = outline.map(([x, y]): Vec3 => [
		...projection.toLocal(x, y),
		site.sampleGround(x, y).height
	]);
	const assets = world.listAssets('parcel');
	const kinds = new Map(
		world
			.listAssets('graph-edge')
			.concat(assets)
			.map(({ id, kind }) => [id, kind])
	);
	const parcels = new Map(world.holdings.parcels.map((parcel) => [parcel.id, parcel]));
	const isHouse = (id: string) => kinds.get(id) === 'house';
	const toneOf = (id: string) =>
		isHouse(id) ? styleTones[id.replace('house/courtyard-', '') as StyleId] : 'lawn';
	const readBrushParams = (id: string) => (isHouse(id) ? brushParams : {});
	const previewBody = (parcel: Parcel, id: string, assetId: string, height: number) =>
		projection.projectBody(parcel, isHouse(assetId) ? height : groveLawnLiftM, id, toneOf(assetId));
	const previewSpaces = new Map<string, CellSpace | undefined>();

	/** Uses the parcel's terrain-clipped cell space directly, even before or without a buildable house. */
	function readPreviewSpace(parcel: Parcel): CellSpace | undefined {
		if (parcel.publicUse) return undefined;
		if (previewSpaces.has(parcel.id)) return previewSpaces.get(parcel.id);
		let space: CellSpace | undefined;
		try {
			const resolved = world.resolveHost({ kind: 'parcel', id: parcel.id });
			if (resolved.kind === 'parcel' && 'site' in resolved)
				space = createParcelSpace(resolved.site);
		} catch (error) {
			if (!(error instanceof UnavailableHostError)) throw error;
		}
		previewSpaces.set(parcel.id, space);
		return space;
	}
	/** Draws the brushes on the first parcel every house style can build. */
	function createSpecimens() {
		const sketchOptions = {
			marginRatio: defaults.sandboxSpecimenMarginRatio,
			decimals: defaults.sandboxSpecimenDecimals
		};
		for (const parcel of world.holdings.parcels) {
			if (parcel.publicUse) continue;
			const host = { kind: 'parcel', id: parcel.id } as const;
			const scratch = world.createDocument();
			const placements = assets.map(({ id }) => {
				scratch.apply([
					{ ...world.place(id, host, readBrushParams(id)), seed: defaults.sandboxSpecimenSeed }
				]);
				const placement = scratch.readPlacement(host);
				scratch.undo();
				return { id, placement, house: placement && world.resolveHouse(placement) };
			});
			if (placements.some(({ id, house }) => isHouse(id) && house?.status !== 'placed')) continue;
			return new Map(
				placements.flatMap(({ placement, house }) => {
					if (!placement) return [];
					const { assetId } = placement;
					const drawables =
						house?.status === 'placed'
							? projection.projectParcelHouse(house, placement, {
									level: 'plain',
									budget: blockTriangleBudget,
									tone: toneOf(assetId)
								})
							: projection.projectPlacement(
									world.build(placement),
									kinds.get(assetId) ?? '',
									assetId
								);
					return [[assetId, projectSketch(drawables, sketchOptions)] as const];
				})
			);
		}
		return new Map<string, ReturnType<typeof projectSketch>>();
	}
	return {
		createSpecimens,
		clickSlopPx: defaults.sandboxClickSlopPx,
		world,
		projection,
		points,
		viewContextFill: defaults.sandboxViewContextFill,
		assets,
		brushParams,
		isHouse,
		readBrushParams,
		previewBody,
		readPreviewSpace,
		parcels,
		/** Projects the document's current house approaches through the Paths palette. */
		projectConnections(document: ReturnType<typeof createSandboxDocument>) {
			return world.buildHouseConnections(document).map(({ placement, parcelId, object }) => {
				const strokeSegments = object.anchors.flatMap(({ position: [x, y, z] }) => [
					...projection.toLocal(x, y),
					z
				]);
				const drawables = projection
					.projectPlacement(object, 'access', placement.id)
					.map((part): Drawable => {
						const { stroke } = part;
						if (!stroke) return part;
						// The ground plan already overlays the lane. Keep the approach legible through it.
						return {
							...part,
							preserveColor: true,
							strokeSegments,
							stroke: { ...stroke, hidden: stroke.opacity }
						};
					});
				return { parcelId, id: placement.id, drawables };
			});
		},
		/** Turns the current placements and their party walls into deferred build requests. */
		createCache: (document: ReturnType<typeof createSandboxDocument>) =>
			createPlacementCache<TownRequest>(
				document,
				(placement, house, adjoining) => {
					if (world.isHouseConnection(placement)) return { placement };
					const tone = toneOf(placement.assetId);
					const parcel =
						placement.host.kind === 'parcel' ? parcels.get(placement.host.id) : undefined;
					const where = parcel && { parcel };
					if (house?.status === 'unbuildable') return { placement, ...where, reason: house.reason };
					if (house) {
						let dressed: PlacedSandboxHouse | undefined;
						return withPlacement(
							{
								placement,
								house,
								...where,
								salience: {
									block: house.parcel.blockId,
									features: house.features
								},
								program: readStoreyProgram(house),
								project: (detail, placement) => {
									if (!dressed && detail.level !== 'plain' && adjoining.length) {
										const peerHouse = world.resolveHouse(placement, adjoining);
										dressed = peerHouse?.status === 'placed' ? peerHouse : house;
									}
									return projection.projectParcelHouse(
										detail.level === 'plain' ? house : (dressed ?? house),
										placement,
										{ ...detail, tone }
									);
								}
							},
							placement
						);
					}
					const object = world.build(placement);
					return {
						placement,
						...where,
						build: () =>
							projection.projectPlacement(object, kinds.get(placement.assetId) ?? '', placement.id)
					};
				},
				world.resolveHouse,
				withPlacement
			)
	};
}

/** Keeps the build queue aligned with current requests, cancelling any slot that is no longer buildable. */
export function submitPlacementRequests(
	queue: ReturnType<typeof createBuildQueue<readonly Drawable[]>>,
	requests: ReadonlyMap<string, PlacementRequest>,
	details: ReadonlyMap<string, Detail>,
	serials: WeakMap<PlacementRequest, number>,
	nextSerial: () => number
) {
	for (const [id, request] of requests) {
		const build = request.build;
		const detail = details.get(id);
		if (!build || !detail) {
			queue.cancel(id);
			continue;
		}
		let serial = serials.get(request);
		if (serial === undefined) {
			serial = nextSerial();
			serials.set(request, serial);
		}
		const key = `${serial}/${detail.level}/${detail.budget}`;
		queue.submit({ id, key, run: () => build(detail) });
	}
}

/** Collects built drawables or plain silhouettes for buildable requests, skipping gardens and overrides. */
export function collectPlacedDrawables(
	requests: ReadonlyMap<string, PlacementRequest>,
	queue: ReturnType<typeof createBuildQueue<readonly Drawable[]>>,
	bodies: WeakMap<PlacementRequest, Drawable>,
	previewBody: (parcel: Parcel, id: string, assetId: string, height: number) => Drawable,
	overrides?: ReadonlyMap<string, Drawable | undefined>
) {
	const shown: Drawable[] = [];
	for (const [id, request] of requests) {
		if (overrides?.has(id)) continue;
		if (!request.build) continue;
		const product = queue.read(id);
		if (product) {
			shown.push(...product);
			continue;
		}
		if (!request.parcel) continue;
		let body = bodies.get(request);
		if (!body) {
			const height = readPreviewHeight(Number(request.placement.params.height ?? 0));
			body = previewBody(request.parcel, id + '/body', request.placement.assetId, height);
			bodies.set(request, body);
		}
		shown.push(body);
	}
	if (overrides) for (const body of overrides.values()) if (body) shown.push(body);
	return shown;
}
