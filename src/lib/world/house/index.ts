/** Module: Validates house documents and builds their geometry, dress and gravity checks. */
export {
	/** The seven part kinds in application order, each with its phase and its types. */
	partKinds,
	/** The one shared list of body roles, the same in every typology and style. */
	houseRoles,
	/** The sides a port can sit on. */
	portSides,
	/** The typologies: functions that emit the base parts of a house. */
	typologyIds,
	/** The shape vocabularies: body profiles, roofs, openings and rims per body role. */
	styleIds,
	/** The load paths, separate from a deletable `frame` part. */
	houseStructures,
	/** Why a part or one target body was skipped; a missing or skipped body causes no draw. */
	skipReasons,
	/** What a part does: one of the seven kinds. */
	type PartKind,
	/** The pipeline phase that applies a kind: body, structure or dress. */
	type PartPhase,
	/** Which variant of a kind a part is. */
	type PartType,
	/** Types of the `mass` kind. */
	type MassType,
	/** Types of the `pose` kind. */
	type PoseType,
	/** Types of the `cut` kind. */
	type CutType,
	/** Types of the `shell` kind. */
	type ShellType,
	/** Types of the `span` kind. */
	type SpanType,
	/** Types of the `frame` kind. */
	type FrameType,
	/** Types of the `dress` kind. */
	type DressType,
	/** A role from `houseRoles`; as a target it addresses all bodies of that role. */
	type Role,
	/** A body a typology emits, numbered per role in emission order (`wing-1`). */
	type TypologyBodyId,
	/** A body a user adds, named by the id of its `mass` part (`capsule-1`). */
	type UserBodyId,
	/** One body of a house, from its typology or from a user. */
	type BodyId,
	/** A side from `portSides`. */
	type PortSide,
	/** A port of one body, such as `wing-1.east`. */
	type Port,
	/** The target of a part: a role, a body or a port; absent means the whole house. */
	type PartTarget,
	/** A typology from `typologyIds`. */
	type TypologyId,
	/** A style from `styleIds`. */
	type StyleId,
	/** A load path from `houseStructures`. */
	type HouseStructure,
	/** A reason from `skipReasons`. */
	type SkipReason,
	/** Options of a `mass` part. */
	type MassOptions,
	/** Options of a `pose` part, angles in radians. */
	type PoseOptions,
	/** Options of a `cut` part. */
	type CutOptions,
	/** Options of a `shell` part. */
	type ShellOptions,
	/** Options of a `span` part between two ports of the same house. */
	type SpanOptions,
	/** Options of a `frame` part. */
	type FrameOptions,
	/** Options of a `dress` part. */
	type DressOptions,
	/** The options a part of one kind carries: type, target and parameters. */
	type PartOptions,
	/** One part without identity, with resolved numbers. */
	type PartSpec,
	/** A part identity `<type>-<n>`, such as `loggia-1`, counted per type; never reused. */
	type PartId,
	/** The id of a part of one kind, such as `loggia-1` for a `cut`. */
	type PartIdOfKind,
	/** One user part as the document stores it; kind, type and id prefix agree. */
	type Part,
	/** The options `part.set` may change; never kind, type or a mass role. */
	type PartSettings,
	/** The shared inputs `width`, `height` (meters) and `complexity` (0 to 1). */
	type HouseInputs,
	/** Where the house stands: parcel cells or a free polygon. */
	type HouseSite,
	/** Alignment switches for grid, space and neighbors. */
	type HouseAlignment,
	/** Per-slot overrides of the style's material role slots. */
	type SlotOverrides,
	/** A house id `house-<n>`, never reused in its scene. */
	type HouseId,
	/** The one document a house is a pure function of. */
	type HouseDocument,
	/** The fields a caller may set on a house in one call. */
	type HouseSettings,
	/** The scene document: seed, house counter and houses. */
	type SceneDocument,
	/** How a part fared on one body it targets. */
	type BodyReading,
	/** Whether a part applied, or why it was skipped. */
	type PartStatus,
	/** One part of a build in application order with its status. */
	type PartReading,
	/** The reading of one user part, as `part.read()` returns it. */
	type UserPartReading,
	/** The read shape of a build: figures, checks and part readings. */
	type HouseResult,
	/** A built house: its read shape plus its geometry. */
	type HouseBuild,
	/** Measured geometry, part counts and force for a built house. */
	type HouseFigures,
	/** World-space geometry published by the build pipeline. */
	type HouseGeometry,
	/** A placed body with its measured bounds, footprint and surfaces. */
	type HouseBodyGeometry,
	/** A shell in world meters attached to one body. */
	type HouseShellGeometry,
	/** A fitted span between two addressed ports. */
	type HouseSpanGeometry,
	/** Dress geometry grouped by the kind of surface or placement. */
	type HouseDressGeometry,
	/** An ordered set of world-space faces attached to one body. */
	type DressSurface,
	/** A non-flat roof solid and its active shape. */
	type HouseRoofGeometry,
	/** An exterior cladding field and its measured area. */
	type HouseFieldGeometry,
	/** A replayable registry asset placement on a body. */
	type HouseAssetGeometry,
	/** What a build reads beyond the document. */
	type HouseBuildContext,
	/** Shared block and polygon sizing inputs for a site context. */
	type HouseBuildContextOptions,
	/** A face derived from the footprint and height of a neighboring document. */
	type HouseNeighborFace,
	/** A typology number drawn only when its part's target check passed. */
	type DrawnNumber,
	/** Typology part options: every number may be drawn lazily. */
	type TypologyPartOptions,
	/** One part as a typology emits it. */
	type TypologyPart,
	/** What a typology reads: inputs, derived stories and its random stream. */
	type TypologyInput,
	/** A typology: a pure step list that emits base parts. */
	type Typology,
	/** Options for a new house document; id and seed have world defaults. */
	type HouseDocumentOptions,
	/** Options for a new scene document; the seed has a world default. */
	type SceneDocumentOptions,
	/** One edit of a house document. */
	type HouseEdit,
	/** One edit of a scene document. */
	type SceneEdit,
	/** The world functions HE4 exports; they own every document rule. */
	type HouseFunctions
} from './contract';

export {
	/** Captures the parcel pose and detached fine-cell layout for a courtyard document. */
	createParcelHouseSite,
	/** Traces the single external outline of a fine-cell space in world meters. */
	readCellSpaceRing
} from './parcel-columns';

/** Resolved neutral input schema shared by the parcel builder and its registered assets. */
export { parcelHouseParams } from './parcel-occupancy';

export {
	/** Reads the addressed site and neighbor faces for one house document in a scene. */
	createHouseBuildContext,
	/** Reads a single-house polygon site context with optional neighbor faces. */
	createHousePolygonContext
} from './site-context';

export {
	/** Creates a detached house with the default templates, metric inputs and seed for its id. */
	createHouseDocument,
	/** Creates an empty scene with the supplied seed or the default seed of the random stream. */
	createSceneDocument,
	/** Lists detached documents with consecutive variations starting after the given house. */
	listHouseVariants,
	/** Lists the style ids in vocabulary order. */
	listStyles,
	/** Lists the typology ids in vocabulary order. */
	listTypologies,
	/** Validates and detaches decoded house data. */
	validateHouse,
	/** Validates and detaches a decoded scene and its houses. */
	validateScene
} from './documents';
export {
	/** Applies one validated edit to a detached copy of a house. */
	createEditedHouse,
	/** Applies one validated edit to a detached copy of a scene. */
	createEditedScene
} from './edits';
/** Creates one detached typology part, preserving any lazy numeric options. */
export { createTypologyPart } from './parts';

export {
	/** Builds one house from a document and its resolved site context. */
	buildHouse,
	/** Returns detached figures, structural checks and ordered part readings. */
	readHouse
} from './build-house';

/** Returns the water passport used by the th-23 roof basin fixture. */
export { createRoofBasinStudyPassport } from './roof-basin-study';

export {
	/** Iterates the world-meter geometry, slots and stable IDs of a house build. */
	readHouseGeometryParts,
	/** Iterates the stable channels and packed meshes of a cladding field. */
	readHouseFieldParts,
	/** A packed dress field channel with its owning finish and stable part ID. */
	type HouseFieldPart,
	/** One addressable house mesh with its slot and layer. */
	type HouseGeometryPart
} from './geometry-parts';

/** Numeric part fields and their metric or unitless editor ranges. */
export { partNumberFields } from './part-numbers';
