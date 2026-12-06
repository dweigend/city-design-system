/** Module: Owns occupied addresses, face-connected module bodies and their oriented ports. */

/** Module body geometry, port addresses and their lookup. */
export {
	isAlteredBody,
	moduleInsetM,
	modulePorts,
	readBodyPatchTriangles,
	readFacing,
	readModuleBodies,
	readPortIndex,
	readPortKey,
	readPortRef,
	readPorts,
	type BodyPatch,
	type ModuleBody,
	type ModulePort,
	type PortFacing,
	type PortRef,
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
	moduleOccupancy,
	readModuleCells,
	readGrowthCells,
	type Occupancy,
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
	BodyFaceRef,
	BodyFrameParameters,
	BodyInsertParameters,
	BodyShellParameters,
	BodyOpeningKind,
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
	bodyFrameRanges,
	directBearingGapM,
	hasLocalBodyFrame,
	buildBodyFrame,
	readBodyFramePoint,
	worldBodyFrame,
	type ResolvedBodyFrame
} from './local-frame';

/** Box insertion, surviving surfaces and material solids. */
export {
	buildSinkInsertion,
	isBoxInsertionBody,
	readSinkFaces,
	readSinkSolids,
	clipBodyLanding,
	readCutHost,
	hasSinkCrossing,
	type SinkMaterial,
	type SinkInsertion,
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
	buildPiercedShell,
	readPierceablePlate,
	readShellParts,
	readShellExit,
	bodyPierceDefaults,
	type PierceGuest,
	type PierceOpening
} from './shell-pierce';

export {
	/** Circumscribes points by equally spaced facet planes moved out by a clearance. */
	readFacetOutline,
	/** Joins per-core facet outlines into one plan with re-entrant notches. */
	readShellOutline
} from './shell-outline';

export { bodyAlignment, bodyInsertRanges } from './body-settings';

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
export { readExposedPrismGuest, type PrismOpening } from './prism-ports';

export { hasBearingMaterial } from './bearing-contact';
export { buildBearingSolid } from './bearing-solid';
export { measureBodyOverhang } from './cantilever';

/** Geometry dimensions and supply interfaces derived from the module passport. */
export { readBasinDimensions, readWaterStorage, type WaterStorage } from './infrastructure';
