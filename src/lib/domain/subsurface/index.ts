/** Module: Samples terrain and soil and resolves surveyed subsurface works. */

export {
	/** Continuous height sampler and linear-piece boundaries in world metres. */ createTerrainSampler,
	/** Available ground profiles. */ terrainModes,
	/** A flat, sloping or terraced profile. */ type TerrainMode,
	/** Datum, origin, metric gradient and optional terrace dimensions. */ type TerrainSpec,
	/** Continuous height sampler with segment break lines. */ type TerrainSampler
} from './terrain';
export {
	/** Tests the full segment and its vertical offset below piecewise-linear ground. */ readGroundClearance,
	/** Tests a span above or below every piece of a terrain profile. */ readTerrainSpanClearance,
	/** Verifies clearance against a conservative terrain elevation bound. */ readTerrainBoundClearance,
	/** Verifies the complete corridor of a terrain span. */ readTerrainCorridorClearance
} from './terrain-clearance';
export {
	/** Draws six ordered layers and a groundwater elevation from independently keyed streams. */ buildSoilColumn,
	/** Finds the layer at an elevation, assigning shared contacts to the deeper layer. */ readSoilStratum,
	/** Finds the first competent rock able to carry the pressure and accommodate the embedment. */ readBearingStratum,
	/** Soil identities in order from the surface downward. */ soilKinds,
	/** Soil identity used in geotechnical records. */ type SoilKind,
	/** Vertical interval and nominal capacity and hydraulic conductivity. */ type SoilStratum,
	/** A surveyed vertical column with absolute groundwater elevation. */ type SoilColumn
} from './soil';
export {
	/** Tests a segment against inclusive bounds expanded by the required clearance on every axis. */ readClearSegment,
	/** Finds a deterministic shortest path in the obstacle corner visibility graph. */ buildClearanceRoute,
	/** Throws unless the box is finite with strictly positive size on all axes. */ validateSubsurfaceBounds
} from './clearance';
export {
	/** Seats a footing on shallow soil or sizes its bearing check against the first competent rock. */ buildBearingFoundation,
	/** Accounts for a rectangular excavation in one surveyed column and reports water protection. */ buildBasementExcavation,
	/** Pad bounds, tributary gravity load and terrain relief in metres. */ type FootingSpec,
	/** Addressed excavated polygon prism. */ type BasementSpec
} from './earthworks';

export {
	/** Builds a service solid from its resolved route or tank envelope. */ buildUtilityGeometry,
	/** Reads cut rings for a standalone swept axis. */ readUtilityCutRings
} from './utility-geometry';

export {
	/** Derives addressed archaeological remains inside the cultural interval. */ buildCulturalRemains,
	/** Stable address, plan limits and optional kind of a cultural survey plot. */ type RemainsSpec
} from './remains';

export {
	/** Occupied box, vertical footprint prism or swept axis in world metres. */ type SubsurfaceObstacle,
	/** Resolves the measured counterclockwise contact ring of a bounded prism. */ readFootprint
} from './obstacle-shapes';

/** Routes mains, risers and tunnels, or validates a storage or geothermal work. */
export { buildSubsurfaceUtility } from './utilities';
/** Tests a surveyed prism against another occupied work including swept conduits. */
export { readPrismOverlap } from './prism-overlap';
export {
	/** Available underground services. */ type Service,
	/** Addressed underground storage or linear service. */ type UtilitySpec
} from './utility-types';

/** Triangulates a surveyed CCW plan ring for solid clipping and metric integration. */
export { readFootprintTriangles } from './contact-ring';
