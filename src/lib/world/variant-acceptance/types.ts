import type { Bounds3, Vec2, Vec3 } from '../../core/geometry';
import type {
	PortRef,
	BodyFaceRef,
	BodyInsertParameters,
	RibbonUse,
	ResolvedBodyFrame,
	ModuleBody
} from '../../domain/module-body';
import type { GravityResult, MemberGraph } from '../../domain/structure';
import type {
	BodyModelGeometry,
	BodyModelNode,
	HollowKind,
	BodyPierceEvidence,
	BodySinkEvidence
} from '../architecture-graph';

/** A closed convex portion of occupied material in world metres. Face loops wind outward. */
export type AcceptanceSolid = Readonly<{ body: string; facesM: readonly (readonly Vec3[])[] }>;

/** A circulation port resolved to a door rim or a walkable deck face. */
export type WalkablePort = Readonly<{
	port: PortRef;
	target:
		| { door: string }
		| { deck: BodyFaceRef }
		| { threshold: { edge: 'floor' | 'top'; boundaryM: readonly Vec3[] } };
}>;

/** Geometry and evidence for the defining feature of a declared operation. */
export type PresenceOperation = Readonly<{ id: string }> &
	(
		| {
				kind: 'placement';
				body: string;
				slotBoundsM: Bounds3;
				fullBodyBoundsM: Bounds3;
				fill: Vec3;
				setbackM: number;
		  }
		| ({ kind: 'insert-intent'; shell?: string } & BodyInsertParameters)
		| { kind: 'pierce-policy'; required: boolean; guests?: readonly string[] }
		| { kind: 'shell'; body: string; core: readonly string[] }
		| ({ kind: 'sink' } & Omit<BodySinkEvidence, 'id'>)
		| ({ kind: 'pierce' } & Omit<BodyPierceEvidence, 'id'>)
		| { kind: 'hollow'; body: string; use: HollowKind; ends: number; marginM: number }
		| { kind: 'ribbon'; body: string; uses: readonly RibbonUse[]; thicknessM: number }
		| { kind: 'polar'; frames: readonly ResolvedBodyFrame[] }
		| { kind: 'cantilever'; body: string; bearing: string; maxRatio: number }
		| { kind: 'suspension'; body: string; bearing: string }
		| { kind: 'frame'; frame: string; source?: ModuleBody }
		| {
				kind: 'canopy' | 'span';
				body: string;
				axis: Vec2;
				bearings: readonly Readonly<{ joint: string; patchM: readonly Vec3[] }>[];
		  }
	);

/** Measurements alongside the architecture graph's tagged world-space geometry. */
export type AcceptanceInput = Readonly<{
	geometry: BodyModelGeometry;
	revision: Readonly<{ recipe: string; config: string }>;
	/** Expected storey elevations by level, including any irregular entrance storey. */
	storeysM: Readonly<Record<number, number>>;
	/** Declared landing openings and their elevations, keyed independently of cut geometry. */
	landings?: readonly Readonly<{
		door: string;
		port: PortRef;
		level: number;
		elevationM: number;
	}>[];
	/** Storey addresses assigned to particular link ends by the recipe. */
	landingLinks?: readonly Readonly<{ link: string; port: PortRef; level: number }>[];
	/** Uncut host boundaries, keyed by stable face address. Needed for a cut reaching an edge. */
	hostBoundaries?: readonly Readonly<{ face: BodyFaceRef; outerM: readonly Vec3[] }>[];
	/** Convex decomposition after cuts. Holes, recesses and inserts have their actual empty space. */
	solids: readonly AcceptanceSolid[];
	bear: Readonly<{
		graph: Pick<MemberGraph, 'joints'>;
		bodyJoints: Readonly<Record<string, readonly string[]>>;
		foundationJoints: readonly string[];
	}>;
	gravity: Pick<GravityResult, 'unsupported' | 'reactions' | 'balanced' | 'rejectedTransfers'>;
	walkablePorts?: readonly WalkablePort[];
	frames?: readonly Extract<BodyModelNode, { op: 'body-frame' }>['params'][];
	/** Presence declarations emitted by the generator for each active body operation. */
	operations: readonly PresenceOperation[];
	/** Count from generator source when available. */
	freeNumbers?: number;
	/** Opening groups declared to have uniform spacing and alignment. */
	repeatingGroups?: readonly (string | Readonly<{ id: string; openings: readonly string[] }>)[];
	/** Repeated physical bodies in authored order and the vector between their centres. */
	repeatingBodies?: readonly Readonly<{ id: string; bodies: readonly string[]; stepM: Vec3 }>[];
	/** Dimensions that must use registered section sizes. */
	dimensionStock?: readonly Readonly<{ body: string; axis: 0 | 1 | 2; spanM: number }>[];
	/** Additional authored relations measured against the published openings. */
	pilotRelations?: PilotRelations;
}>;

/** A hard invariant violation with stable subject IDs and optional observed value. */
export type AcceptanceFailure = Readonly<{
	rule: string;
	subjects: readonly string[];
	message: string;
	measured?: number;
}>;

/** One named parameter set passed unchanged to the generator for each seed. */
export type VariantParamChange<Params> = Readonly<{ label: string; params: Params }>;

export type HorizontalAxis = 0 | 1;

/** Independently authored opening relationships from the PILOT hybrid rule sheet. */
export type PilotRelations = Readonly<{
	glazing?: readonly Readonly<{
		id: string;
		axis: HorizontalAxis;
		centerM: number;
		jambM: number;
	}>[];
	ranks?: readonly Readonly<{ a: readonly string[]; b: readonly string[]; pitchM: number }>[];
	slots?: readonly Readonly<{
		sill: string;
		crown: string;
		slit: string;
		axis: HorizontalAxis;
		jambM: number;
	}>[];
	jambs?: readonly Readonly<{
		door: string;
		loggia: string;
		axis: HorizontalAxis;
		offsetM: number;
	}>[];
	stairs?: readonly (Readonly<{ link: string; ground: Vec3; landing: Vec3 }> &
		({ door: string } | { port: PortRef }))[];
	trays?: readonly Readonly<{
		opening: string;
		floor: BodyFaceRef;
		crest: BodyFaceRef;
		datumM: number;
		floorM?: number;
		rimM: number;
	}>[];
}>;
