/** Module: Creates addressed plan grids from a sampled site. */
import { defaults } from '../../../config/terrain-grid';
import { createCatalog } from '../../core/catalog';
import { distance, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { defineParams, resolveParams } from '../../core/params';
import { Random, uint32Limit } from '../../core/random';
import { carrier, freeQuad, ringMean, type Candidate, type Carrier, type Node } from './carrier';
import {
	createWorldReference,
	encodeKey,
	encodePair,
	readWorldReference,
	type ReferenceResolution
} from '../../core/ref';
import { createPlanarTopology, readPlanarSubset } from '../../core/topology';
import { meetsQuality, quality } from './metrics';
import { insideOutline } from './outline';
import { bands, cartesian, contour, hex, polar, square, triangle } from './regular';
import { alignShore } from './shore-morph';
import { shorelineMorphLimits } from '../../../config/terrain-grid';
import { shoreline, usableShoreRing } from './shore';
import { townscaper } from './townscaper';
import { readPolygonCandidates, type TerrainGridPolygon } from './polygons';
import { voronoi } from './voronoi';
import { contourBearing, siteOutline, type HeightAt, type Site } from './site';

/** Fixed datum and bearing with either a simple world-XY outline or full rectangle dimensions
 * in meters. An outline closes implicitly and accepts either winding. Rectangle cornerCut trims
 * each corner by that fraction of both edges (0 to 0.5). Grow by enclosing the previous site. */
export type TerrainGridSite = Site;

/** Supported nominal cell size in meters. */
export const terrainGridParams = defineParams({
	cellSize: {
		label: 'Cell size',
		unit: 'm',
		default: defaults.organicCellSizeM,
		min: defaults.minimumCellSizeM,
		max: defaults.maximumCellSizeM,
		step: defaults.cellSizeStepM
	}
});

/** Immutable quality limits in plan (radians and ratio) and grade limit (rise/run). */
export { quality as terrainGridQuality } from './metrics';
/** Metric and dimensionless bounds on shore-driven changes to the carrier embedding. */
export { shorelineMorphLimits } from '../../../config/terrain-grid';

/** Addressed vertex with sampled position, in meters with Z up. */
export type TerrainGridVertex = Readonly<{ id: string; position: Vec3; shore?: Node['shore'] }>;

/** Counterclockwise polygon. Neighbor i is across edge i→(i+1), or null at the boundary. */
export type TerrainGridCell = Readonly<{
	/** When classified, the original plan cell cover before shoreline clipping. */
	groundKind?: GroundKind;
	/** Height at the arithmetic mean of the ring corners, in meters. */
	centerHeight?: number;
	id: string;
	vertexIds: readonly string[];
	neighbors: readonly (string | null)[];
}>;

/** Cover read from the site sampler. Water is a fallback for samplers without a water type. */
export type GroundKind = 'dry' | 'river' | 'tributary' | 'lake' | 'water';

/** Carrier family and canonical namespace for local plan addresses. */
export type PlanIdentity = Readonly<{ variant: PlanVariant | 'polygons'; scope: string }>;

/** Detached, deeply frozen cells, incident vertices, and oriented boundary edges with land to the left. */
export type TerrainGrid = Readonly<{
	identity: PlanIdentity;
	cells: readonly TerrainGridCell[];
	vertices: readonly TerrainGridVertex[];
	boundary: readonly (readonly [from: string, to: string])[];
}>;

/** Available plan families in display order. */
export const planVariants = [
	'organic',
	'square',
	'hex',
	'triangle',
	'bands',
	'contour',
	'polar',
	'voronoi',
	'free-quad',
	'townscaper-quad',
	'cartesian'
] as const;

/** Plan topology selected before clipping and ground sampling. */
export type PlanVariant = (typeof planVariants)[number];

type PlanSpecification = {
	generate?: Carrier;
	checkQuality?: boolean;
	defaultSize?: number;
	cellSide: number;
};

const sameSide = /* Exact arithmetic: cell side equals tile size. */ 1;
const planSpecifications: Record<PlanVariant, PlanSpecification> = {
	organic: {
		generate: carrier,
		checkQuality: true,
		defaultSize: terrainGridParams.cellSize.default,
		cellSide: defaults.quadCellSideRatio
	},
	square: { generate: square, cellSide: sameSide },
	hex: { generate: hex, cellSide: defaults.hexCellSideRatio },
	triangle: { generate: triangle, cellSide: defaults.triangleCellSideRatio },
	bands: { generate: bands, cellSide: sameSide },
	contour: { generate: contour, cellSide: sameSide },
	polar: { generate: polar, cellSide: sameSide },
	voronoi: { generate: voronoi, cellSide: sameSide },
	'free-quad': { generate: freeQuad, checkQuality: true, cellSide: defaults.quadCellSideRatio },
	'townscaper-quad': { generate: townscaper, cellSide: defaults.townscaperCellSideRatio },
	cartesian: { cellSide: sameSide }
};

const plans = createCatalog({
	rows: planVariants.map((id) => ({ id, ...planSpecifications[id] })),
	missingError: () => new RangeError('Unknown plan grid variant')
});

/** Equivalent square side of the mean cell at cell size 1, per plan family, measured on a flat
 * 1.2 km crop. Divide a target side in meters by it to get the cell size of a family. Polar
 * cells widen with their ring, so polar keeps 1. */
export const planCellSide: Readonly<Record<PlanVariant, number>> = Object.freeze(
	Object.fromEntries(plans.rows.map(({ id, cellSide }) => [id, cellSide])) as Record<
		PlanVariant,
		number
	>
);

/** Pure height sampler in meters. Return undefined to exclude unavailable ground, such as water.
 * The datum and its 10 m XY probes require finite heights. */
export type TerrainGridOptions = Readonly<{
	seed: number;
	site: TerrainGridSite;
	/** Distinguishes independently editable sites with identical carrier inputs. */
	scope?: string;
	variant?: PlanVariant;
	heightAt: (x: number, y: number) => number | undefined;
	parameters?: Readonly<{
		/** Nominal tile size in meters. On Cartesian plans this is the X spacing. */
		cellSize?: number;
		/** Cartesian Y spacing in meters, defaulting to cellSize. */
		cartesianDepthM?: number;
	}>;
	/** Optional ground elevation for fitting the reference frame when its datum is unavailable
	 * for building. The datum and its 10 m probes still require finite heights. */
	referenceHeightAt?: (x: number, y: number) => number;
	/** Optional grade limit over whole cell chords. Water and unavailable ground are still
	 * sampled at the edge spacing. With no cell-wide limit the default grade applies per interval. */
	maximumCellGrade?: number;
	/** Optional total rise over the accepted cell's sampled ground, in meters. When supplied,
	 * it replaces the default point grade test. */
	maximumCellRise?: number;
	/** Maximum span between probes, 1 m by default. More than 512 subdivisions throws. */
	edgeSampleStep?: number;
	/** Optional signed clearance from a buildable shoreline in meters. Crossing cells are
	 * trimmed to one dry polygon before validating its ground. */
	shore?: Readonly<{
		clearanceAt: (x: number, y: number) => number;
		/** Signed clearance from water before any setback. When omitted, the alignment width
		 * test uses clearanceAt. */
		waterClearanceAt?: (x: number, y: number) => number;
		/** Align the uncut carrier before classifying and clipping its cells. */
		align?: boolean;
		minimumEdge: number;
		minimumArea: number;
	}>;
	/** Optional predicate checked at the centroid and across each polygon at the given
	 * maximum spacing in meters, in addition to the default edge and chord checks. */
	surface?: Readonly<{ sampleStep: number; accepts: (x: number, y: number) => boolean }>;
}>;

function subdivisionCount(length: number, spacing: number) {
	const count = Math.max(1, Math.ceil(length / spacing));
	if (count > defaults.maximumSampleSubdivisions)
		throw new RangeError('Terrain grid sample subdivisions exceed the limit');
	return count;
}

// Signed distance is 1-Lipschitz. If the endpoint clearances cover the interval,
// no closer probe is needed. Near the setback, descend to the configured precision.
function setbackSegment(clearanceAt: (x: number, y: number) => number) {
	function dryBetween(a: Vec2, b: Vec2, da: number, db: number, lengthM: number): boolean {
		if (da < 0 || db < 0) return false;
		if (da + db >= lengthM) return true;
		const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const dm = clearanceAt(...mid);
		if (dm < 0) return false;
		if (lengthM <= shorelineMorphLimits.clearanceSampleStepM) return true;
		return dryBetween(a, mid, da, dm, lengthM / 2) && dryBetween(mid, b, dm, db, lengthM / 2);
	}
	return (a: Vec2, b: Vec2, lengthM: number) =>
		dryBetween(a, b, clearanceAt(...a), clearanceAt(...b), lengthM);
}

function samples(
	heightAt: TerrainGridOptions['heightAt'],
	maximumCellGrade: number | undefined,
	maximumCellRise: number | undefined,
	edgeSampleStep: number,
	referenceHeightAt: TerrainGridOptions['referenceHeightAt'],
	clearanceAt: NonNullable<TerrainGridOptions['shore']>['clearanceAt'] | undefined
) {
	const heights = new Map<string, number | undefined>();
	const edges = new Map<string, boolean>();
	const drySegment = clearanceAt && setbackSegment(clearanceAt);
	const height = (node: Node) => {
		if (!heights.has(node.id)) heights.set(node.id, read(...node.xy));
		return heights.get(node.id);
	};

	function read(x: number, y: number) {
		if (clearanceAt && clearanceAt(x, y) < 0) return undefined;
		const z = heightAt(x, y);
		if (z !== undefined && !Number.isFinite(z)) throw new RangeError('Invalid ground height');
		return z;
	}

	function validSegment(a: Node, b: Node) {
		let previous = height(a);
		const end = height(b);
		if (previous === undefined || end === undefined) return false;
		const length = distance(a.xy, b.xy);
		if (maximumCellGrade !== undefined && Math.abs(end - previous) > maximumCellGrade * length)
			return false;
		const steps = subdivisionCount(length, edgeSampleStep);
		const maxRise =
			maximumCellGrade === undefined && maximumCellRise === undefined
				? (quality.maximumGrade * length) / steps
				: Infinity;
		for (let index = 1; index <= steps; index++) {
			const t = index / steps;
			const z =
				index === steps
					? end
					: read(a.xy[0] + t * (b.xy[0] - a.xy[0]), a.xy[1] + t * (b.xy[1] - a.xy[1]));
			if (z === undefined || Math.abs(z - previous) > maxRise) return false;
			previous = z;
		}
		return drySegment?.(a.xy, b.xy, length) ?? true;
	}

	return {
		height,
		read,
		datumHeight: ((x, y) => {
			const z = referenceHeightAt ? referenceHeightAt(x, y) : heightAt(x, y);
			if (z === undefined || !Number.isFinite(z))
				throw new RangeError('Terrain grid datum has no finite ground');
			return z;
		}) satisfies HeightAt,
		validEdge(a: Node, b: Node) {
			const key = encodePair(a.id, b.id);
			if (!edges.has(key)) edges.set(key, a.id < b.id ? validSegment(a, b) : validSegment(b, a));
			return edges.get(key);
		}
	};
}

function toTerrainGrid(
	identity: PlanIdentity,
	candidates: readonly Candidate[],
	height: (node: Node) => number | undefined,
	properties: (cell: Candidate) => Pick<TerrainGridCell, 'groundKind' | 'centerHeight'>
): TerrainGrid {
	const { faces, boundary } = createPlanarTopology(
		candidates.map(({ id, corners }) => ({
			id,
			vertexIds: Object.freeze(corners.map(({ id }) => id))
		}))
	);
	const vertices = new Map<string, TerrainGridVertex>();
	const cells = faces.map(({ id, vertexIds, neighbors }, index) => {
		const cell = candidates[index];
		for (const node of cell.corners) {
			if (vertices.has(node.id)) continue;
			const position = Object.freeze([
				...node.xy,
				required(height(node), 'accepted vertex height')
			] as const);
			vertices.set(
				node.id,
				Object.freeze({ id: node.id, position, ...(node.shore ? { shore: node.shore } : {}) })
			);
		}
		return Object.freeze({ id, vertexIds, neighbors, ...properties(cell) });
	});
	return Object.freeze({
		identity,
		cells: Object.freeze(cells),
		vertices: Object.freeze([...vertices.values()]),
		boundary
	});
}

function generateGrid(
	{
		site,
		scope,
		seed,
		heightAt,
		parameters,
		variant = 'organic',
		maximumCellGrade,
		maximumCellRise,
		edgeSampleStep = quality.maximumSampleStep,
		shore,
		surface,
		referenceHeightAt
	}: TerrainGridOptions,
	cover?: (point: Vec2) => GroundKind
) {
	const { generate, checkQuality, defaultSize = defaults.regularCellSizeM } = plans.get(variant);
	const outline = siteOutline(site);
	if (typeof heightAt !== 'function') throw new TypeError('Expected a ground height sampler');
	if (!Number.isInteger(seed) || seed < 0 || seed >= uint32Limit)
		throw new RangeError('Invalid terrain grid seed');
	const { cellSize } = resolveParams(terrainGridParams, {
		cellSize: parameters?.cellSize ?? defaultSize
	});
	const depthM = parameters?.cartesianDepthM ?? cellSize;
	if (
		parameters?.cartesianDepthM !== undefined &&
		(variant !== 'cartesian' ||
			!Number.isFinite(depthM) ||
			depthM < defaults.minimumCellSizeM ||
			depthM > defaults.maximumCellSizeM)
	)
		throw new RangeError('Expected Cartesian Y spacing within the supported cell size bounds');
	if (
		maximumCellGrade !== undefined &&
		(!Number.isFinite(maximumCellGrade) || maximumCellGrade < 0)
	)
		throw new RangeError('Expected a nonnegative finite cell grade limit');
	if (maximumCellRise !== undefined && (!Number.isFinite(maximumCellRise) || maximumCellRise < 0))
		throw new RangeError('Expected a nonnegative finite cell rise limit');
	if (surface && (!Number.isFinite(surface.sampleStep) || surface.sampleStep <= 0))
		throw new RangeError('Expected a positive finite surface sample spacing');
	if (!(Number.isFinite(edgeSampleStep) && edgeSampleStep > 0))
		throw new RangeError('Expected a positive finite edge sample spacing');
	const ground = samples(
		heightAt,
		maximumCellGrade,
		maximumCellRise,
		edgeSampleStep,
		referenceHeightAt,
		shore?.clearanceAt
	);
	ground.datumHeight(...site.origin);
	const bearing = contourBearing(site, ground.datumHeight);
	const identity = Object.freeze({
		variant,
		scope: encodeKey([
			'terrain-plan/1',
			scope ?? null,
			variant,
			seed,
			cellSize,
			...site.origin,
			...(variant === 'cartesian' ? [depthM] : [site.bearing])
		])
	});
	const includes = insideOutline(outline);
	const accepted = [];
	const layout = [];
	const kinds = new Map<string, GroundKind>();
	const clip = shore && shoreline(shore.clearanceAt);
	const buildCarrier = generate ?? cartesian(depthM);
	const carrierBearing = variant === 'townscaper-quad' ? site.bearing : bearing;
	const carrierCells = [
		...buildCarrier(site, outline, carrierBearing, cellSize, Random.create({ seed }))
	].filter(({ corners }) => {
		const plan = corners.map(({ xy }) => xy);
		return plan.length >= 3 && (!checkQuality || meetsQuality(plan)) && includes(plan);
	});
	const cells = shore?.align
		? alignShore(carrierCells, shore.clearanceAt, includes, shore.waterClearanceAt)
		: carrierCells;
	for (const source of cells) {
		if (cover) {
			layout.push(source);
			const center = ringMean(source.corners);
			kinds.set(source.id, cover(center));
			if (kinds.get(source.id) !== 'dry') continue;
		}
		const corners = clip ? clip(source.corners) : source.corners;
		if (corners.length < 3) continue;
		if (
			shore &&
			corners.some((corner, index) => corner !== source.corners[index]) &&
			!usableShoreRing(corners, shore)
		)
			continue;
		const cell = { id: source.id, corners };
		if (
			!cell.corners.every((from, i) =>
				cell.corners.slice(i + 1).every((to) => ground.validEdge(from, to))
			)
		)
			continue;
		if (shore || surface || maximumCellRise !== undefined) {
			let low = Infinity;
			let high = -Infinity;
			if (
				!validSurface(corners, surface?.sampleStep ?? edgeSampleStep, (x, y) => {
					if (!shore && maximumCellRise === undefined) return surface?.accepts(x, y) ?? true;
					const z = ground.read(x, y);
					if (z === undefined || (surface && !surface.accepts(x, y))) return false;
					low = Math.min(low, z);
					high = Math.max(high, z);
					return maximumCellRise === undefined || high - low <= maximumCellRise;
				})
			)
				continue;
		}
		accepted.push(cell);
	}
	const grid = toTerrainGrid(identity, accepted, ground.height, (cell) => ({
		centerHeight: ground.read(...ringMean(cell.corners)),
		...(cover ? { groundKind: 'dry' as const } : {})
	}));
	const plan = cover
		? toTerrainGrid(
				identity,
				layout,
				({ xy }) => ground.datumHeight(...xy),
				({ id }) => ({
					groundKind: required(kinds.get(id), 'plan cover')
				})
			)
		: grid;
	return { grid, plan };
}

/** Derives a detached plan from a site, uint32 seed and pure sampler. The organic carrier
 * defaults to 40 m cells and uses relaxed, split quads. Other carriers default to 15 m.
 * Cartesian uses world-aligned X and Y spacing, with the same bounds on both axes. The site
 * outline selects complete cells. Townscaper relaxes seeded quads inside fixed hexagonal patches.
 * Fixed addresses retain vertices and cells as the crop
 * grows around the same datum. Cells must fit wholly inside the crop. Edges and diagonals
 * sampled at up to 1 m spacing by default reject unavailable ground. Grade defaults to 20% at each
 * interval, or can be limited over whole chords or as a sampled cell height range. Organic and
 * free quads also enforce the published angle and edge-ratio limits. Invalid inputs throw. */
function create(options: TerrainGridOptions): TerrainGrid {
	return generateGrid(options).grid;
}

/** Creates one continuous grid and its setback-clipped buildable subset. Cover is sampled at
 * the arithmetic mean of each plan cell's corners after alignment. Wet centers always reserve the cell
 * for water. Dry centers retain their clipped polygon if it passes the ground checks.
 * Supply referenceHeightAt for the uncut vertices if heightAt excludes wet ground. */
function createPlan(options: TerrainGridOptions, cover: (point: Vec2) => GroundKind) {
	return generateGrid(options, cover);
}

/** Checks a convex ring on a triangular sampling mesh. */
function validSurface(
	[a, ...ring]: readonly Node[],
	sampleStep: number,
	accepts: NonNullable<TerrainGridOptions['surface']>['accepts']
) {
	const { centroid } = measurePolygon([a, ...ring].map(({ xy }) => xy));
	if (!centroid || !accepts(...centroid)) return false;
	for (let i = 1; i < ring.length; i++) {
		const b = ring[i - 1].xy;
		const c = ring[i].xy;
		const splits = subdivisionCount(
			Math.max(distance(a.xy, b), distance(b, c), distance(c, a.xy)),
			sampleStep
		);
		for (let u = 0; u <= splits; u++) {
			for (let v = 0; u + v <= splits; v++) {
				const x = a.xy[0] + ((b[0] - a.xy[0]) * u + (c[0] - a.xy[0]) * v) / splits;
				const y = a.xy[1] + ((b[1] - a.xy[1]) * u + (c[1] - a.xy[1]) * v) / splits;
				if (!accepts(x, y)) return false;
			}
		}
	}
	return true;
}

/** Takes plan cells in first-occurrence order, ignoring repeated IDs and rebuilding adjacency. */
function select(grid: TerrainGrid, ids: readonly string[]): TerrainGrid {
	const { faces, boundary, hasVertex } = readPlanarSubset(grid.cells, ids);
	return Object.freeze({
		identity: grid.identity,
		cells: faces,
		vertices: Object.freeze(grid.vertices.filter(({ id }) => hasVertex(id))),
		boundary
	});
}

/** Scopes a local cell key for exchange with a consumer of the same plan. */
export function readPlanCellRef(grid: TerrainGrid, cellId: string) {
	return createWorldReference(grid.identity.scope, 'plan-cell', cellId);
}

const polygonScopeTag = 'terrain-polygons/1';

function polygonReferenceScope(world: string) {
	// Earlier named plans included their geometry after the namespace.
	try {
		const key: unknown = JSON.parse(world);
		if (
			Array.isArray(key) &&
			key[0] === polygonScopeTag &&
			typeof key[1] === 'string' &&
			key.length > 2 &&
			key.slice(2).every((atom) => typeof atom === 'string')
		)
			return encodeKey([polygonScopeTag, key[1]]);
	} catch {
		// Other worlds need not use the tuple codec.
	}
	return world;
}

/** Reads a cell from a serialized reference in this plan's namespace. */
export function readPlanCell(
	grid: TerrainGrid,
	input: unknown
): ReferenceResolution<TerrainGridCell> {
	const ref = readWorldReference(input);
	if (!ref) return { status: 'invalid-reference' };
	const { variant, scope } = grid.identity;
	if (ref.world !== scope && (variant !== 'polygons' || polygonReferenceScope(ref.world) !== scope))
		return { status: 'different-world' };
	if (ref.kind !== 'plan-cell') return { status: 'unsupported-kind' };
	const value = grid.cells.find(({ id }) => id === ref.key);
	return value ? { status: 'resolved', value } : { status: 'missing' };
}

export type {
	/** A keyed, implicitly closed XY plan ring. */ TerrainGridPolygon
} from './polygons';

/** Builds a detached flat plan in meters from simple CCW rings in input order. Exact shared
 * XY endpoints weld vertices. Vertex IDs come from their canonical polygon corner and
 * reverse incidences define neighbors. A vertex may touch
 * another ring at a shared corner. Empty input, duplicate or empty IDs, invalid rings, crossings,
 * overlaps and partial seams throw RangeError. The result is deeply frozen and the inputs are
 * never mutated. A caller namespace identifies an editable plan across geometry changes. */
function fromPolygons(polygons: readonly TerrainGridPolygon[], namespace?: string): TerrainGrid {
	const candidates = readPolygonCandidates(polygons);
	const identity = Object.freeze({
		variant: 'polygons' as const,
		scope:
			namespace === undefined
				? encodeKey([
						polygonScopeTag,
						null,
						...candidates.map(({ id, corners }) =>
							encodeKey([id, ...corners.map(({ xy }) => encodeKey(xy))])
						)
					])
				: encodeKey([polygonScopeTag, namespace])
	});
	const datumZ = /* Exact arithmetic: elevation of the XY plane. */ 0;
	return toTerrainGrid(
		identity,
		candidates,
		() => datumZ,
		() => ({ centerHeight: datumZ })
	);
}

/** Factory and selection of immutable terrain grids. */
export const TerrainGrid = Object.freeze({ create, createPlan, fromPolygons, select });

/** Edge topology and shortest paths for routing between plan cells. */
export {
	/** Reads unique plan edges in first-incidence order. */
	planEdges,
	/** Reads surviving edges of the clipped grid with original plan support and shoreline provenance. */
	dryPlanEdges,
	/** Indexes the caller's eligible edges once. */
	planEdgeGraph,
	/** An undirected edge with a canonical ID, end nodes and incident cells. */
	type PlanEdge,
	/** A walkable segment, with ascending fractions on its original support when present. */
	type DryPlanEdge,
	/** A directed walk over plan-grid edges, in traversal order, measured in horizontal meters. */
	type PlanEdgePath,
	/** A plan edge oriented in the direction of traversal. */
	type OrientedPlanEdge
} from './edge-path';

/** Returns the same undirected edge ID whichever endpoint is first. */
export { planEdgeId } from './edge-path';
