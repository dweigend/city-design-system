/** Module: Owns occupied addresses, face-connected module bodies and their oriented ports. */

/** Module body geometry, port addresses and their lookup. */
export {
	/** Whether the body has been fitted, inserted or carved. */
	isAlteredBody,
	/** Module body inset in meters, shared with geometry that meets the body. */
	moduleInsetM,
	/** Defines an owner-bound aperture on a dockable outer patch, if a valid aperture fits. */
	modulePorts,
	/** Reads outward physical triangles, including remnant triangulation. */
	readBodyPatchTriangles,
	/** Classifies a face normal as a side, floor or roof. */
	readFacing,
	/** Reads face-connected module bodies and their ports in module ID order. */
	readModuleBodies,
	/** Reads the port index keyed by module and socket. */
	readPortIndex,
	/** Creates the lookup key for a port address. */
	readPortKey,
	/** Reads a module-and-socket address from a port. */
	readPortRef,
	/** Reads the dockable ports of a body in patch order. */
	readPorts,
	/** A module's exposed face and its inset loop. */
	type BodyPatch,
	/** An occupied body, its cell addresses, patches and ports. */
	type ModuleBody,
	/** An owner-bound aperture with an outward right-handed frame. */
	type ModulePort,
	/** A port's orientation on its body. */
	type PortFacing,
	/** The stable pair of module ID and socket address. */
	type PortRef,
	/** The source and adjacent cell addresses and facing of a port. */
	type PortRole
} from './body';
/** Reads exposed patches in cell and boundary order. */
export { readBodyPatches } from './body-patches';
export {
	/** Sites on an occupied cap can start a new body through a marked tree foundation foot. */
	readFoundationCaps
} from './foundation';
/** Occupancy edits, module membership and growth eligibility. */
export {
	/** Applies a preset or edits a cell, returning occupancy and sorted module reassignments. */
	moduleOccupancy,
	/** Reads address-ordered cells for each module in ID order. */
	readModuleCells,
	/** Reads eligible growth cells from ground, faces and supported tree feet. */
	readGrowthCells,
	/** Maps each occupied address to its module ID. */
	type Occupancy,
	/** One cell's reassignment between module IDs. */
	type OccupancyMove
} from './occupancy';
export type {
	/** Groups of parcels with shared building rights. */
	BuildingRights,
	/** Address space, rights, optional foundation marks and an opaque passport slot. */
	ModuleSite
} from './site';

/** Named faces, transforms, cuts and port outcomes. */
export type {
	/** A face in its body's stable address space. */
	BodyFaceRef,
	/** Rigid transform from a named child frame to its parent. */
	BodyFrameParameters,
	/** One guest pose and the ordered entry faces of its atomic cut. */
	BodyInsertParameters,
	/** Plates around the pre-attachment extent of the selected core bodies. */
	BodyShellParameters,
	/** Kind of a through-opening in a host face. */
	BodyOpeningKind,
	/** Original aperture identity and its unique surviving face, or its rejection. */
	CutPortRecord
} from './body-model';

/** Fill and setback parameters for a body's placement inside its occupied slots. */
export type { BodyPlacementParameters } from './placement-types';

export {
	/** Inspector ranges for fill and additional side setback. */
	bodyPlacementRanges,
	/** World-frame cell-union defaults. */
	bodyPlacementDefaults,
	/** Resolves the shape and ports of a body within its occupied slots. */
	fitModuleBody
} from './placement';

/** Validated body frames and world-space transforms. */
export {
	/** Inspector ranges for yaw and horizontal offset. */
	bodyFrameRanges,
	/** Greatest vertical gap allowed for a direct bearing. */
	directBearingGapM,
	/** Whether a body is physically placed in a named frame. */
	hasLocalBodyFrame,
	/** Composes a validated child frame after its parent. */
	buildBodyFrame,
	/** Maps a local point to world metres, including the frame translation. */
	readBodyFramePoint,
	/** Reserved identity transform. */
	worldBodyFrame,
	/** Composed local-to-world rigid transform. */
	type ResolvedBodyFrame
} from './local-frame';

/** Box insertion, surviving surfaces and material solids. */
export {
	/** Poses a guest and atomically cuts its ordered box hosts. */
	buildSinkInsertion,
	/** Whether the body is a plain, non-physical box in its frame that a sink insertion can cut. */
	isBoxInsertionBody,
	/** Faces exposed to air after the sink and contact suppression. */
	readSinkFaces,
	/** Closed convex material after cuts, in world metres. */
	readSinkSolids,
	/** Cuts a span landing into the named wall of a placed box body. */
	clipBodyLanding,
	/** Resolves remnant faces and surviving apertures on a cut host. */
	readCutHost,
	/** Checks a sink's resolved volume against a nonparticipant. */
	hasSinkCrossing,
	/** Local box material and its ordered cuts. */
	type SinkMaterial,
	/** An immutable sink transaction. */
	type SinkInsertion,
	/** One convex post-cut volume for measurements. */
	type SinkSolid
} from './insert';

export {
	/** Inspector ranges for shell clearance, facets and rim. */
	bodyShellRanges,
	/** Fixed plate thickness of a shell in metres. */
	bodyShellThicknessM,
	/** Builds the plates, coping and leg seats of a shell around captured cores. */
	buildShell,
	/** One planar face of a shell piece. */
	type ShellFace,
	/** A convex plate or coping prism. */
	type ShellPiece,
	/** A resolved shell body. */
	type ShellGeometry,
	/** One opening cut through a plate, in plate coordinates. */
	type ShellOpening
} from './shell';

/** Shell piercing, exit geometry and editable clearance settings. */
export {
	/** Cuts a framed opening where a posed guest crosses an outer shell plate face. */
	buildPiercedShell,
	/** The plate index named by an outer plate face. */
	readPierceablePlate,
	/** Closed convex material of every shell piece, including cut plates and collars. */
	readShellParts,
	/** The plate a horizontal guest axis leaves the shell through, with face distances. */
	readShellExit,
	/** Collar, margin and protrusion settings and the inspector range of pierce. */
	bodyPierceDefaults,
	/** A guest box crossing a shell. */
	type PierceGuest,
	/** The resolved opening of one pierced plate. */
	type PierceOpening
} from './shell-pierce';

export {
	/** Circumscribes points by equally spaced facet planes moved out by a clearance. */
	readFacetOutline,
	/** Joins per-core facet outlines into one plan with re-entrant notches. */
	readShellOutline
} from './shell-outline';

export {
	/** Physical thresholds for flush contacts and deliberate offsets between body faces. */
	bodyAlignment,
	/** Editable insertion depth and per-side clearance ranges in metres. */
	bodyInsertRanges
} from './body-settings';

export {
	/** Builds an independent convex prism with its own faces and apertures. */
	buildFreeBody,
	/** Identity, frame, dimensions, profile and bearing intent of a free prism. */
	type FreeBodyParameters
} from './free-body';
export {
	/** Forms a continuous thick folded plate with mitered joints. */
	buildRibbonBody,
	/** Ordered section, stock and bearing intent of a ribbon. */
	type RibbonParameters,
	/** Architectural use of a ribbon segment. */
	type RibbonUse
} from './ribbon-body';
export {
	/** Subtracts a validated convex cutter and publishes face loops and port changes atomically. */
	buildPrismCut
} from './prism-cut';
export type {
	/** Entry rim, sweep direction and blind depth or through exit. */
	PrismCutParameters
} from './prism-path';
export {
	/** Reads the typed module entry of a versioned site passport. */
	readModulePassport,
	/** An addressed water or energy service connection. */
	type InfrastructurePort,
	/** Optional module infrastructure and owner metadata. */
	type ModulePassport,
	/** Versioned site collection of module passports. */
	type ModulePassportRegister
} from './site';

/** Poses a convex prism and cuts each named host in one detached transaction. */
export { buildPrismInsertion } from './prism-insert';

/** Reads the volume in cubic metres of a convex body material piece. */
export { readPhysicalVolume } from './physical-volume';

export {
	/** Reads water and energy service ports with their surviving physical apertures. */
	readInfrastructurePorts,
	/** Service parameters paired with the current metric aperture. */
	type ModuleInfrastructurePort
} from './infrastructure';

/** A named end aperture of a prism cut. */
export {
	/** Reads the named end apertures of a prism cut. */
	readExposedPrismGuest,
	/** A named end aperture of a prism cut. */
	type PrismOpening
} from './prism-ports';

/** Tests the complete convex footprint against the body's outward, coplanar material faces. */
export { hasBearingMaterial } from './bearing-contact';
/** The outward cap rings and side quads of a square bearing member, in stable face order. */
export { buildBearingSolid } from './bearing-solid';
/** Measures the worst horizontal projection against the receiver's width in that direction. */
export { measureBodyOverhang } from './cantilever';

/** Geometry dimensions and supply interfaces derived from the module passport. */
export {
	/** Resolves a square basin from its gross volume, water depth and declared water service IDs. */
	readBasinDimensions,
	/** Reads water storage connected to live apertures. */
	readWaterStorage,
	/** Water storage volume and supply interfaces of a module. */
	type WaterStorage
} from './infrastructure';

export {
	/** Reads body patches or exposed sink faces with their slots and provenance. */
	readBodyFaces,
	/** Reads exposed shell pieces with ordered cuts and collar openings. */
	readShellFaces,
	/** Reads ordered loft caps and sides with their encoded addresses. */
	readLoftFaces,
	/** Reads the world-space loops and face keys of a physical attachment. */
	readAttachmentFaces,
	/** Resolved planar surface with world loops, provenance and a caller-specific slot. */
	type BodyFace,
	/** Geometric or structural role of a resolved body face. */
	type BodyFaceRole
} from './body-faces';

export {
	/** Spans ordered frontage bays at each course, with a cuff at each end. */
	createBandShell,
	/** Surveyed frontage grips and course dimensions in meters. */
	type BandShellSpec
} from './shell-bands';

export {
	/** Spans the four cyclic grips of a tensile sail. */
	createTensileSail,
	/** Cyclic corner grips, optional edge grips and normalized membrane settings. */
	type TensileSailSpec
} from './shell-tensile-sail';

export type {
	/** A surveyed attachment address and its XYZ position in meters. */
	ShellGrip
} from './shell-grips';

export {
	/** Builds a band shell or tensile sail from its explicit survey. */
	buildSurveyedShell,
	/** Survey and type discriminator for a band shell or tensile sail. */
	type SurveyedShellSpec
} from './shell-survey';
