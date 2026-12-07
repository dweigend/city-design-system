/** Module: Samples metric polygons and constructs edge-compatible and aperiodic tiling patches. */

export {
	/** Draws best-candidate weighted sites using an explicit continuing Mulberry32 stream.
	 * Processes greatest clearance first, then greatest radius, with input index as the tie-break.
	 * Tests a fixed number of darts per weight, using two draws per dart. Retains the first feasible
	 * dart for the first site, then maximizes the minimum power distance to placed sites. Returns detached sites
	 * in input order and optionally their Laguerre cells. Throws RangeError for invalid geometry,
	 * weights or configuration. See the report for the distinction between proof and search limits. */
	drawPowerSamples,
	/** A simple outer ring in XY meters and optional disjoint interior holes, either winding. */
	type SamplingPolygon,
	/** Pairwise exclusion radius and boundary clearance in meters. Clearance defaults to radius.
	 * Two sites are separated by at least the sum of their radii, and the Laguerre weight is radius squared. */
	type SamplingWeight,
	/** Sets the positive integer dart budget per weight (default 64) and opts into cells. */
	type PowerSamplingOptions,
	/** A site in meters, linked to the requested weight by zero-based index. */
	type PowerSample,
	/** Placement and rejection counts with missed indices. The impossible flag certifies infeasibility
	 * by an extent or disk area bound. Search exhaustion leaves feasibility undecided. */
	type PowerSamplingReport,
	/** Detached points, report and optional cells in the same order as the points. */
	type PowerSamplingResult
} from './power';

/** Convex fragments of one Laguerre cell, partitioned by a polygon decomposition. */
export type { LaguerreCell } from './laguerre';

export {
	/** Creates a rectangular grid in row order, with row zero at the north edge. Randomizes
	 * compatible choices using the supplied stream as each position is visited and backtracks
	 * on dead ends. A null result exhausts the finite search. Edge matching alone does not
	 * guarantee mathematical aperiodicity unless the tile set itself is aperiodic.
	 * The array structure is new and tile references are shared with the input. Throws RangeError
	 * for invalid dimensions or tiles and does not change inputs apart from the RNG. */
	createWangTileGrid,
	/** A pre-oriented Wang tile with a string label on each cardinal edge. */
	type WangTile
} from './wang';

export {
	/** Covers inclusive metric bounds with whole tiles from the published Spectre hierarchy,
	 * in substitution order. Every returned tile intersects the bounds. Scale is the positive
	 * edge chord length in meters. Returns detached coordinates and orientation-preserving
	 * poses. Throws RangeError for invalid inputs,
	 * unrepresentable scale, or a box beyond the configured substitution budget. */
	createSpectreTiling
} from './spectre';

export {
	/** Inclusive axis-aligned XY bounds in meters. */
	type SpectreBounds,
	/** Maximum substitution depth, an integer from zero to the default of seven. */
	type SpectreOptions,
	/** One directed cubic Bézier edge with its exact shared endpoints and control points. */
	type SpectreEdge,
	/** One whole strictly chiral Spectre. Its boundary is given by cubic edges with chord endpoints
	 * in vertices. The metric translation and rotation in radians describe an orientation-preserving pose. */
	type SpectreTile
} from './spectre-types';
