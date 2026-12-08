import { isFiniteVector, isSimpleRingCounterclockwise, type Vec2 } from '../../core/geometry';
import { defaultStoreyHeightM } from '../../domain/cell-space';
import {
	createArchitectureSite,
	readBlockSite,
	type SiteEdge,
	type ArchitectureSizing
} from '../architecture-site';
import type {
	HouseBuildContext,
	HouseBuildContextOptions,
	HouseDocument,
	HouseId,
	HouseNeighborFace,
	SceneDocument
} from './contract';
import { validateHouse, validateScene } from './documents';
import { readHouseIdentity } from './ids';

const defaultEngineRevision = 'house-engine/1';
const polygonOrigin: Vec2 = /* Exact arithmetic: local XY origin. */ [0, 0];
const defaultSizing = { datumZ: 0, levelHeightM: defaultStoreyHeightM };
const unrotated = /* Exact arithmetic: identity rotation in radians. */ 0;

function squareFootprint(width: number): readonly Vec2[] {
	if (!Number.isFinite(width) || width <= 0) throw new RangeError('House width must be positive');
	const halfWidth = width / 2;
	return [
		[-halfWidth, -halfWidth],
		[halfWidth, -halfWidth],
		[halfWidth, halfWidth],
		[-halfWidth, halfWidth]
	];
}

function readWorldFootprint({ site, inputs }: HouseDocument): readonly Vec2[] {
	if (site.kind !== 'polygon') throw new RangeError('Expected a polygon site');
	const {
		at = polygonOrigin,
		rotate = unrotated,
		footprint = squareFootprint(inputs.width)
	} = site;
	if (!isFiniteVector(at, 2) || !Number.isFinite(rotate))
		throw new RangeError('A polygon site needs a finite position and rotation');
	if (
		!footprint.every((point) => isFiniteVector(point, 2)) ||
		!isSimpleRingCounterclockwise(footprint)
	)
		throw new RangeError('A polygon site needs a simple counterclockwise footprint');
	const cosine = Math.cos(rotate);
	const sine = Math.sin(rotate);
	return footprint.map(([east, north]) => [
		at[0] + east * cosine - north * sine,
		at[1] + east * sine + north * cosine
	]);
}

function readPolygonSizing(house: HouseDocument, fallback: ArchitectureSizing): ArchitectureSizing {
	const layout = house.site.kind === 'polygon' ? house.site.parcelLayout : undefined;
	if (!layout) return fallback;
	const levels = layout.storeyHeightsM.length;
	const cap = layout.storeyElevationsM[levels] - layout.storeyElevationsM[0];
	const first = layout.storeyHeightsM[0];
	return {
		...fallback,
		datumZ: layout.storeyElevationsM[0],
		levelHeightM: layout.storeyHeightsM.every((height) => height === first) ? first : cap / levels,
		storeys: levels,
		maxLevels: levels
	};
}

function readParcelSite(house: HouseDocument, block: HouseBuildContextOptions['block']) {
	if (!block || house.site.kind !== 'parcel')
		throw new RangeError(`House ${house.id} needs a shared block for its parcel site`);
	return readBlockSite(block, house.site.cells);
}

function readNeighborEdges(
	house: HouseDocument,
	block: HouseBuildContextOptions['block'],
	datumZ: number
): readonly SiteEdge[] {
	if (house.site.kind === 'parcel') return readParcelSite(house, block).edges;
	const ring = readWorldFootprint(house);
	return ring.map((from, side) => ({ from, to: ring[(side + 1) % ring.length], baseZ: datumZ }));
}

/** Builds a free polygon address space or selects parcel cells in the supplied block. Faces
 * come from the other documents' footprints, in scene then boundary order. Missing houses,
 * missing parcel block inputs and invalid sites throw RangeError. The scene is unchanged. */
export function createHouseBuildContext(
	scene: SceneDocument,
	houseId: HouseId,
	options: HouseBuildContextOptions = {}
): HouseBuildContext {
	const checkedScene = validateScene(scene);
	const { id: checkedHouseId } = readHouseIdentity(houseId);
	const house = checkedScene.houses.find(({ id }) => id === checkedHouseId);
	if (!house) throw new RangeError(`Unknown house ${checkedHouseId}`);
	const { block, engineRevision = defaultEngineRevision } = options;
	const sizing = options.sizing ?? {
		datumZ: block?.lattice.datumZ ?? 0,
		levelHeightM: block?.lattice.levelHeightM ?? defaultStoreyHeightM
	};
	const { align } = house.site;
	const neighborFaces =
		align === false || align?.neighbors === false
			? []
			: checkedScene.houses.flatMap((neighbor): HouseNeighborFace[] =>
					neighbor.id === checkedHouseId
						? []
						: readNeighborEdges(neighbor, block, readPolygonSizing(neighbor, sizing).datumZ).map(
								(edge) => ({
									...edge,
									house: neighbor.id,
									topZ: edge.baseZ + neighbor.inputs.height
								})
							)
				);
	if (house.site.kind === 'parcel') {
		if (!block)
			throw new RangeError(`House ${checkedHouseId} needs a shared block for its parcel site`);
		const { cells } = readBlockSite(block, house.site.cells);
		return {
			engineRevision,
			addressSpace: block.space,
			lattice: block.lattice,
			siteCells: cells,
			blockSpace: block.space,
			...(block.rights && { rights: block.rights }),
			neighborFaces
		};
	}

	return createHousePolygonContext(house, { ...options, sizing }, neighborFaces);
}

/** Builds one polygon site's address space in world meters with the supplied neighbor faces.
 * Honors the document's alignment setting. The document and faces are unchanged. */
export function createHousePolygonContext(
	document: HouseDocument,
	{
		block,
		lattice = 'box',
		engineRevision = defaultEngineRevision,
		sizing: fallback = defaultSizing
	}: HouseBuildContextOptions = {},
	neighborFaces: readonly HouseNeighborFace[] = []
): HouseBuildContext {
	const house = validateHouse(document);
	const sizing = readPolygonSizing(house, fallback);
	const site = createArchitectureSite(
		{
			kind: 'polygon',
			polygons: [{ id: house.id, ring: readWorldFootprint(house) }],
			levels: Math.ceil(house.inputs.height / sizing.levelHeightM),
			namespace: house.id
		},
		lattice,
		sizing
	);
	if (!site.ok) throw new RangeError(site.message);
	const { align } = house.site;
	return {
		engineRevision,
		addressSpace: site.value.space,
		lattice: site.value.lattice,
		siteCells: site.value.space.cells.map(({ id }) => id),
		...(block && { blockSpace: block.space }),
		neighborFaces: align === false || align?.neighbors === false ? [] : neighborFaces
	};
}
