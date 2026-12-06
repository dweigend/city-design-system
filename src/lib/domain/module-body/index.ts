/** Module: Owns occupied addresses, face-connected module bodies and their oriented ports. */

export {
	/** Whether the body has been fitted, inserted or carved. */
	isAlteredBody,
	/** Module body inset in meters, shared with geometry that meets the body. */
	moduleInsetM,
	/** Defines an owner-bound aperture on a dockable outer patch, if a valid aperture fits. */
	modulePorts,
	/** Reads body patches in cell and boundary order, suppressing faces inside the union. */
	readBodyPatches,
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
export {
	/** Sites on an occupied cap can start a new body through a marked tree foundation foot. */
	readFoundationCaps
} from './foundation';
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

export {
	/** Poses a guest and atomically cuts its ordered box hosts. */
	buildSinkInsertion,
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

import { defaults as bodySettings } from '../../../config/module-body';

/** Physical thresholds for flush contacts and deliberate offsets between body faces. */
export const bodyAlignment = {
	positionToleranceM: bodySettings.positionToleranceM,
	readableOffsetM: bodySettings.readableOffsetM
} as const;

function insertRange([min, initial, max]: readonly number[]) {
	return { min, max, default: initial, step: bodySettings.insertEditStepM };
}

/** Editable insertion depth and per-side clearance ranges in metres. */
export const bodyInsertRanges = {
	depthM: insertRange(bodySettings.insertDepthRangeM),
	clearanceM: insertRange(bodySettings.insertClearanceRangeM)
};
