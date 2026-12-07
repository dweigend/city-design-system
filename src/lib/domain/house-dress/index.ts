/** Module: Builds house dress from resolved metric geometry and explicit dress decisions. */

export {
	/** Style rows, ordered by style ID and keyed within each style by body role. */
	houseDressStyles,
	/** Style IDs derived from the style rows in encounter order. */
	houseDressStyleIds,
	/** Body role names derived from the role rows in encounter order. */
	houseDressRoleNames,
	/** Geometric, opening, planting and slot defaults for a style's body role. */
	type HouseDressDefaults,
	/** Fill choices used by the style rows. */
	type DressFillType,
	/** Flat top, mono-pitch wedge, cone or dome. */
	type RoofShape,
	/** Rectangular, round or triangular opening style choice. */
	type OpeningShape
} from './styles';

export {
	/** Builds a box, round, chamfer, capsule or pod on a convex counter-clockwise outline. */
	createShapedOutline
} from './profiles';

export {
	/** Builds an ordered solid over an outline or returns no extra faces for a flat roof. */
	buildRoofFaces
} from './roofs';

export {
	/** Builds the mitered parapet solid along one outline edge. */
	buildRoofRim
} from './rims';

export {
	/** Ordered polygons of a closed solid, wound outward. */
	type DressFaces
} from './solids';

export {
	/** Reads an oriented wall segment from the given outline edge. */
	readWallFrame,
	/** A metric wall segment with its along direction and outward normal. */
	type WallFrame,
	/** A rectangle in side meters and world elevations. */
	type WallRectangle,
	/** The exposed wall rectangles and the metric tolerance for containment. */
	type WallExposure,
	/** An upright box with center and size in meters and yaw in radians. */
	type DressBox
} from './wall';

export {
	/** Fits neutral rectangular openings and panes along a resolved wall segment. */
	buildWindowBand,
	/** Fits ordered lazy figured pane and collar solids on a resolved wall segment. */
	buildFigureOpenings,
	/** Floor geometry, scale and optional exposure for a window band. */
	type WindowBandOptions,
	/** One rectangular wall opening and its centered pane. */
	type DressWindow,
	/** Resolved wall metrics and per-pane figure decisions. */
	type FigureOpeningOptions,
	/** Lazy solids in pane order, grouped by panes and collars. */
	type FigureOpenings
} from './openings';

export {
	/** Centers a court tree at the outline's vertex mean and returns lazy trunk and crown solids. */
	buildCourtTree,
	/** Builds a planted cap given a metric roof plan, base and rise. */
	buildRoofCap,
	/** Fits a canopy slab to a frontage, floor elevation and body inset. */
	buildEntranceCanopy,
	/** Lazy trunk and crown solids of one court tree. */
	type CourtTree
} from './planting';

export {
	/** Reads a cladding patch with finite nonnegative thickness in meters from a planar body face. */
	readBodyDressPatch,
	/** Builds a patterned facade field and reads its physical area in square meters. */
	buildDressField,
	/** Metric patch with a convex outline and rectangular opening unions. */
	type DressFieldPatch,
	/** Pattern recipe and scale for a cladding field. */
	type DressFieldOptions,
	/** A cladding surface and the physical area after subtracting rectangular holes. */
	type DressField
} from './fields';

export {
	/** Reads ordered load contributions in kN, using only the supplied physical load parameters. */
	readDressDeadLoads,
	/** Explicit measurement and density or point force for one dress item. */
	type DressLoadParameters,
	/** A resolved dress item, its host and its optional load parameters. */
	type DressLoadItem,
	/** The resolved force in kN for one dress item and host. */
	type DressDeadLoad
} from './dead-loads';

// HE6 compatibility
export {
	/** Clips a convex outline inward by a uniform distance in meters. */
	inset as createInsetOutline,
	/** Clips a convex outline inward by a per-side distance in meters. */
	insetSides as createSideInsetOutline,
	/** Builds an inset outline with rounded corners. */
	rounded as createRoundedOutline,
	/** Caps a requested inset by the configured fraction of the outline's inradius. */
	measureInsetDistance,
	/** Reads the capped inset as a fraction of the outline's inradius. */
	measureInsetShare
} from './profiles';

export {
	/** Builds a closed prism between two elevations in meters. */
	buildPrismFaces
} from './roofs';

export {
	/** Builds a square-section bar of the given thickness between metric endpoints. */
	buildSquareBar
} from './solids';

export {
	/** Reads the first-edge planar basis and rebased outline of a nondegenerate ring. */
	readDressFaceFrame,
	/** First-edge basis, size and convex outline in face meters. */
	type DressFaceFrame
} from './face-frame';

export {
	/** Reads whether a complete opening fits in one exposed wall rectangle. */
	fitsOpening as hasOpeningFit
} from './wall';

export {
	/** Subtracts opposite-oriented coincident walls from one upright wall run. */
	readExposedWall,
	/** An outward-oriented wall segment and its occupied elevation interval. */
	type AdjoiningWall
} from './wall-exposure';

export {
	/** Width of a parapet rim in meters. */
	roofRimWidthM,
	/** Maximum distance from a plane when fitting cladding, in meters. */
	dressPlaneToleranceM
} from './fit-dimensions';

export {
	/** Site area thresholds for the dress tiers. */
	houseDressScale,
	/** Selects a dress tier from the site area in square meters. */
	readHouseScale,
	/** A dress tier selected by site area. */
	type HouseScale
} from './scale';

/** Builds the trim and pane of a circular opening. */
export { buildPorthole } from './porthole';
