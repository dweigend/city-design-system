/** Module: Splits metric parcels into addressed fine cells. */

import type { Vec2 } from '../../core/geometry';
import { createCatalog, type Catalog } from '../../core/catalog';
import { defaults } from '../../../config/cell-space';
import { partStrips } from './parts';
import { resolveSides } from './sides';
import { convexParts, cornerQuads, doubleArea, type KeyedRing } from './split';
import { cellWidth, stripRings } from './strips';
import { createCellSpaceStoreys } from './storeys';
import type { CellSpace, CellSpaceHouseRules, FineCell, Parcel } from './types';
import { parcelEdgeId, validate } from './validate';

/** What lies across one side of a fine cell. */
export type { CellSide } from './sides';
/** Strip counts of a parcel and the width measure of a cell's sliver check. */
export {
	/** Returns twice the cell area divided by its perimeter, in meters. */
	cellWidth,
	/** Rounds frontage and mean depth to bounded column and row counts at the target edge length. */
	stripCounts,
	/** Number of columns along the parcel frontage and rows across its depth. */
	type StripCounts
} from './strips';
/** Smallest accepted strip cell width in meters. */
export const minimumStripWidthM = defaults.stripMinimumWidthM;
/** Thrown for a parcel with a vanishing edge or area. */
export { DegenerateParcelError } from './validate';

/** Default river-city storey height, available to callers using uniform sizing. */
export const defaultStoreyHeightM = defaults.storeyHeightM;

/** Storey sizing and world-scoped storey addresses. */
export {
	/** Keeps the existing plan subdivision and replaces its vertical sizing. */
	createCellSpaceStoreys,
	/** Reads just the requested boundary window of a repeating mixed stack. */
	createMixedStoreyBoundaries,
	/** Creates a detached stack of storey heights and their absolute boundary elevations. */
	createStoreyStack,
	/** Storeys in cell order, then from bottom to top, with references in the supplied world. */
	readCellStoreys,
	/** Absolute elevation of a storey boundary, including the roof above the last storey. */
	readStoreyElevation,
	/** Recipe height of a storey, indexed from zero. */
	readStoreyHeight,
	/** World-independent tuple key for a storey. */
	readStoreyKey,
	/** Stable address of a storey in one fine cell. */
	readStoreyRef
} from './storeys';

export {
	/** Vertex average of a fine cell in plan meters. */
	cellCenter,
	/** Whether a cell side opens onto a shared court beyond the parcel. */
	hasCourtAccess,
	/** Whether any cell side faces the parcel frontage. */
	hasFrontage,
	/** Whether an unmatched side is an outside parcel edge rather than a strip seam. */
	isParcelEdge,
	/** Distance from a cell's vertex average to the nearest frontage segment, in meters. */
	measureFrontageDistance,
	/** Hop depths from all cells that have a side with no neighbour. */
	readBoundaryDepth,
	/** Connected components of the selected cells, in cell and side traversal order. */
	readCellComponents,
	/** Breadth-first hop counts across shared cell sides from the given seeds. */
	readCellHops,
	/** The first entrance path's first cell and its first frontage side index, if present. */
	readEntranceSide,
	/** Frontage sides of all cells in cell and side order, as plan segments in meters. */
	readFrontageSegments
} from './graph';

export {
	/** Clips a repeating schedule to the complete storeys in a coarse bay and above a lower bound. */
	createParcelStoreySizing,
	/** A uniform or ordered mixed stack that repeats at each coarse level. */
	type ParcelStoreySchedule
} from './parcel-storeys';

export type {
	/** Construction phase assigned to an addressed storey. */
	StoreyPhase,
	/** Construction phase and use assigned to an addressed storey. */
	StoreyProgram,
	/** Use assigned to an addressed storey. */
	StoreyUse
} from './program';

/** Smallest supported separation of consecutive parcel corners in plan meters. */
export const minimumParcelEdgeM = defaults.minimumEdgeM;

/** Identity of the parcel edge from one corner key to the next. */
export { parcelEdgeId } from './validate';

/** Parcel, fine cell and cell space shapes. */
export type {
	/** Fine plan cells stacked in storeys from the base elevation in meters. */
	CellSpace,
	/** Eligibility and access requirements supplied by the subdivision. */
	CellSpaceHouseRules,
	/** One addressed vertical slice of a fine cell. */
	CellStorey,
	/** Convex counterclockwise cell in meters with stable corner keys and side adjacency. */
	FineCell,
	/** Counterclockwise metric parcel ring with frontage, optional court edges, and storey sizing. */
	Parcel,
	/** Stable corner key and position in plan meters. */
	ParcelCorner,
	/** Recipe input for the vertical extent of a parcel or an existing subdivision. */
	StoreySizing,
	/** Individual storey heights and boundary elevations, with shorthand for uniform stacks. */
	StoreyStack
} from './types';

function refine(quad: KeyedRing, rounds: number): readonly KeyedRing[] {
	let cells: readonly KeyedRing[] = [quad];
	for (let round = 0; round < rounds; round += 1)
		cells = cells.flatMap((cell) => cornerQuads(cell, false));
	return cells;
}

function canonicalRing(parcel: Parcel): KeyedRing {
	const n = parcel.corners.length;
	const ids = parcel.corners.map(({ id }) => id);
	const start = ids.indexOf([...ids].sort()[0]);
	const corners = ids.map((_, i) => parcel.corners[(start + i) % n]);
	return {
		id: encodeURIComponent(parcel.id),
		corner: '',
		ear: null,
		keys: corners.map(({ id }) => id),
		points: corners.map(({ position }) => position),
		edges: corners.map(({ id }, i) => parcelEdgeId(id, corners[(i + 1) % n].id))
	};
}

/** Splits a parcel into fine cells by the GRID-1 rule. The ring starts at its smallest corner key;
 * a re-entrant parcel is ear-clipped into triangles (lowest ear first, no corner on a diagonal),
 * every convex part becomes one quad per corner through its vertex average and edge midpoints, and
 * each quad is refined the same way `rounds` times (an integer from 0 to 3). IDs:
 * `<escaped parcel id>[/ear/<JSON corner keys>]/child/<JSON [corner key]>`, refined cells append
 * `/child/<JSON [corner|next|centre|previous]>`. Invalid parcels throw RangeError, degenerate ones
 * DegenerateParcelError. */
export function createCellSpace(
	parcel: Parcel,
	rounds: number = defaults.refinementRounds
): CellSpace {
	validate(parcel, rounds);
	const parents = convexParts(canonicalRing(parcel)).flatMap((part) => cornerQuads(part, true));
	const cells = parents.flatMap((quad) =>
		refine(quad, rounds).map((cell) => ({ cell, parent: quad.id }))
	);
	return freeze(
		parcel,
		cells.map(({ cell }) => cell),
		cells.map(({ parent }) => parent),
		cells.map(({ cell }) => cell.corner)
	);
}

function freeze(
	parcel: Parcel,
	rings: readonly KeyedRing[],
	parents: readonly string[],
	corners: readonly string[],
	kind?: CellSpace['kind'],
	houseRules?: CellSpaceHouseRules
): CellSpace {
	const sides = resolveSides(rings, new Set(parcel.frontage), new Set(parcel.courtEdges ?? []));
	return createCellSpaceStoreys(
		{
			id: parcel.id,
			...(kind ? { kind } : {}),
			...(houseRules ? { houseRules } : {}),
			cells: Object.freeze(
				rings.map((cell, i) =>
					Object.freeze({
						id: cell.id,
						parent: parents[i],
						corner: corners[i],
						ear: cell.ear,
						quad: Object.freeze(cell.points.map(([x, y]) => Object.freeze<Vec2>([x, y]))),
						cornerIds: Object.freeze([...cell.keys]),
						sides: Object.freeze(sides[i].map((side) => Object.freeze({ ...side })))
					})
				)
			)
		},
		parcel
	);
}

/** Splits a parcel into strip cells that follow its frontage (GRID-1 for town parcels): columns
 * across the lowest keyed frontage edge and depth rows parallel to it, laid as a Coons patch over the
 * four parcel sides (front, the edge after it, the rear chain, the edge before it). Counts come
 * from the frontage length and mean side depth over the target cell edge, between the minimum and
 * maximum cell count; columns break at rear corners so rear sides follow the parcel. A count that
 * leaves a cell non-convex or narrower than the minimum width steps down, columns first; a parcel
 * no count fits (a re-entrant notch the depth rows would cross) is cut into convex parts (the ear
 * triangles merged while convex), each strip-split from its side on the frontage or its longest
 * outer side, with IDs under `<escaped parcel id>/part/<index>`. The parts share the parcel-wide
 * cell budget and their seam segments are paired as neighbours. Throws RangeError when the
 * convex partition alone exceeds the budget. Strip IDs:
 * `<escaped parcel id>/strip/<JSON [column, row]>`, row 0 on the frontage; `parent` is the
 * column `<escaped parcel id>/strip/<JSON [column]>` and `corner` is empty. Throws like
 * `createCellSpace`. */
// Exact arithmetic: no refinement rounds.
export function createStripSpace(parcel: Parcel): CellSpace {
	validate(parcel, /* Exact arithmetic: strip space has no midpoint refinement. */ 0);
	const ring = canonicalRing(parcel);
	const edgeAt = (i: number) =>
		parcelEdgeId(parcel.corners[i].id, parcel.corners[(i + 1) % parcel.corners.length].id);
	const rings = stripRings(parcel, ring.id, edgeAt) ?? partStrips(parcel, ring);
	return freeze(
		parcel,
		rings,
		rings.map(({ corner }) => corner),
		rings.map(() => ''),
		'strip',
		Object.freeze({ minimumWidthM: minimumStripWidthM, requireConnectedEntrance: true })
	);
}

/** Identity of an inner seam between two convex parts, from one corner key to the next. */
export { seamEdgeId } from './parts';

/** Width of a fine cell in meters: twice its area over its perimeter. */
export function fineCellWidth(cell: FineCell): number {
	return cellWidth(cell.quad);
}

/** Plan area of a fine cell in square meters. */
export function cellAreaM2(cell: FineCell): number {
	return doubleArea(cell.quad) / 2;
}

/** Options a subgrid may use when laying out a parcel. */
export type CellSubgridOptions = Readonly<{ refinementRounds?: number }>;

/** A registered parcel-to-cell-space rule. */
export type CellSubgridGenerator = Readonly<{
	id: string;
	create(parcel: Parcel, options: CellSubgridOptions): CellSpace;
}>;

/** Shared corner-quad and frontage-strip rules, ordered by registration. */
export const cellSubgridCatalog = createCatalog({
	rows: [
		Object.freeze({
			id: 'corner-quad' as const,
			create: (parcel: Parcel, { refinementRounds }: CellSubgridOptions) =>
				createCellSpace(parcel, refinementRounds)
		}),
		Object.freeze({ id: 'frontage-strip' as const, create: createStripSpace })
	] satisfies readonly CellSubgridGenerator[]
});

/** Creates a cell space through a registered subgrid. Unknown IDs throw RangeError. */
export function createSubgridSpace(
	parcel: Parcel,
	subgridId: string,
	options: CellSubgridOptions = {},
	catalog: Catalog<CellSubgridGenerator> = cellSubgridCatalog
): CellSpace {
	return catalog.get(subgridId).create(parcel, options);
}
