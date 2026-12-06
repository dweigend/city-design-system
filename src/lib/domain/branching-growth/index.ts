/** Module: Builds addressed vegetation above and below ground and colonizes sampled surfaces. */

export {
	/**
	 * Builds a detached local branch graph for GROW-9, with XY ground at z = 0.
	 * Tree and shrub primary axes share one fork rule with their roots. IDs are local rule
	 * paths. Order is depth-first, with shoots before roots and sibling indices ascending.
	 * Each branch consumes two draws from the caller's continuing stream, azimuth then length.
	 * Spec errors throw before drawing with a code: invalid-branch-spec, invalid-branch-id,
	 * invalid-branch-archetype, invalid-branch-size or invalid-branch-generations.
	 * Does not mutate the spec.
	 */
	buildBranchGraph,
	/** Nominal shoot length size (0.25–32 m), nonblank plant id and archetype. Fork generations are 1–4, default 2. */
	type BranchSpec,
	/** Detached graph with the plant id and versioned, ordered branches in local meters. */
	type BranchGraph,
	/** Rule-path ID, parent branch (null at the ground origin), three polyline points and tube radius in meters. */
	type Branch,
	/** Headless geometry role. Trunk and canopy axes ascend from ground and root axes descend. */
	type BranchRole
} from './branch-graph';

export {
	/**
	 * Projects a generated graph into a detached, frozen PlaceableObject in branch order.
	 * Uses one circular shell per branch, its rule-path ID and geometry role slot. The XY
	 * footprint spans all shells in meters and the ground anchor is at the plant base.
	 * Draws no random numbers and leaves the graph untouched.
	 */
	buildBranchObject,
	/**
	 * Returns detached root polylines in graph order, in local meters at or below ground
	 * (COLOR-9, COLOR-10, GRID-9). Draws no random numbers and leaves the graph untouched.
	 */
	readSubsurfaceLines,
	/** A root's addressed centerline for a subsurface drawing. */
	type SubsurfaceLine
} from './branch-object';

export {
	/**
	 * Runs discrete Open DLA on a fixed surface graph (CITY-10). Anchor samples are occupied
	 * at step zero and supplied by distinct sample ID. Each step draws once to launch uniformly
	 * over the ordered samples or hop along an ordered neighbor edge, then once for adhesion. Occupied launches are skipped,
	 * occupied moves stay in place, and expired walkers relaunch on the next step. A free site
	 * sticks only on contact with a single colony, favoring a single occupied neighbor.
	 * The least favorable of light, moisture and shelter scales adhesion. The first occupied
	 * neighbor in input order becomes the parent. Returns a detached result and advances only rng.
	 * Stops with no anchors, when every site is occupied, or when the budget is spent.
	 * The surface graph is validated once. Each walk step checks the current site's links.
	 * Throws before drawing with a code: invalid-surface-spec, invalid-surface-sample,
	 * invalid-surface-link, invalid-surface-anchor or invalid-surface-step-budget.
	 */
	buildSurfaceColonization,
	/** Required work budget from 0 to 100,000 launch or walk steps. */
	type SurfaceColonizationSpec,
	/** An occupied sample, its founding anchor, attachment parent (null at an anchor) and attachment step. */
	type SurfaceParticle,
	/** Anchors in input order then attachments in step order, with used steps and the termination reason. */
	type SurfaceColonization
} from './surface-colonization';

/**
 * Addressed surface point in meters with ordered reciprocal links to distinct positions.
 * Light and moisture are suitability weights. Exposure is stress (1 is fully exposed).
 * All three are in [0, 1]. Isolated sites are supported.
 */
export type { SurfaceSample } from './surface-samples';
