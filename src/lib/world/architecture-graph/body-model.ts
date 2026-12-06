import type {
	BodyBearingParameters,
	PolarFrameParameters,
	HollowParameters,
	HollowKind
} from './physical-parameters';
import type { FreeBodyParameters, RibbonParameters } from '../../domain/module-body';
import type { ResolvedBodyFrame } from '../../domain/module-body';
import type { PhysicalBearing } from '../architecture-structure';
import type { ArchitectureSlot } from './slots';
import type { ResolvedSpanSupport } from './span-supports';
import type { GraphNode } from '../../core/dataflow';
import type { Vec3 } from '../../core/geometry';
import type {
	BodyFaceRef,
	BodyFrameParameters,
	BodyInsertParameters,
	BodyOpeningKind,
	BodyPlacementParameters,
	BodyShellParameters,
	CutPortRecord,
	ModulePort,
	SinkSolid,
	PortRef
} from '../../domain/module-body';
import type { SpanParameters, SupportParameters } from '../../domain/module-connection';

type ExtensionParameters = {
	'body-free': FreeBodyParameters;
	'body-hollow': HollowParameters;
	'body-ribbon': RibbonParameters;
	'body-polar': PolarFrameParameters;
	'body-cantilever': BodyBearingParameters;
	'body-suspend': BodyBearingParameters;
};

type Parameters = ExtensionParameters & {
	'body-placement': BodyPlacementParameters;
	'body-frame': BodyFrameParameters;
	'body-insert': BodyInsertParameters;
	'body-span': SpanParameters;
	'body-support': SupportParameters;
	'body-shell': BodyShellParameters;
};

/** Serializable dataflow invocation with operation-specific versioned parameters. */
export type BodyModelNode = {
	[K in keyof Parameters]: Omit<GraphNode, 'op' | 'params'> &
		Readonly<{
			op: K;
			params: Parameters[K] & Readonly<{ version: 'body-model/1' }>;
		}>;
}[keyof Parameters];

/** Explicit body operation appended after the standard placement stages. */
export type BodyExtensionNode = Extract<
	BodyModelNode,
	{ op: keyof ExtensionParameters | 'body-insert' | 'body-support' | 'body-placement' }
>;

/** One measured planar surface in world metres with ordered outer and hole loops. */
export type TaggedBodyFace = Readonly<{
	id: BodyFaceRef;
	slot: ArchitectureSlot;
	role: 'exterior' | 'pocket' | 'reveal' | 'joint' | 'collar' | 'shell' | 'span' | 'support';
	parent: string;
	frame: string;
	source: BodyFaceRef;
	opening: string | null;
	/** Authored operation that produced a pocket face or exterior remnant. */
	cut?: string;
	outerM: readonly Vec3[];
	holesM: readonly (readonly Vec3[])[];
}>;

/** Measurement references for one resolved sink, before subtracting its guest. */
export type BodySinkEvidence = Readonly<{
	id: string;
	guest: string;
	depthM: number;
	entryFaces: readonly Readonly<{ face: BodyFaceRef; outerM: readonly Vec3[] }>[];
	envelopes: readonly SinkSolid[];
}>;

/** Measurement references for one resolved pierce: its anchor faces before the cut, the anchor
 * envelopes and the shell openings it cut, in order. */
export type BodyPierceEvidence = Readonly<{
	id: string;
	guest: string;
	shell: string;
	anchors: readonly Readonly<{ face: BodyFaceRef; outerM: readonly Vec3[] }>[];
	envelopes: readonly SinkSolid[];
	openings: readonly string[];
}>;

/** Headless geometry and design references consumed by projections and acceptance checks. */
export type BodyModelGeometry = Readonly<{
	slots: readonly ArchitectureSlot[];
	physicalBearings?: readonly PhysicalBearing[];
	polarFrames?: readonly ResolvedBodyFrame[];
	faces: readonly TaggedBodyFace[];
	ports: readonly ModulePort[];
	cutPorts: readonly CutPortRecord[];
	sinks?: readonly BodySinkEvidence[];
	pierces?: readonly BodyPierceEvidence[];
	sinkSolids?: readonly SinkSolid[];
	spanSolids?: readonly SinkSolid[];
	/** Closed convex plate and coping pieces of every shell. */
	shellSolids?: readonly SinkSolid[];
	spanRejections?: readonly Readonly<{
		id: string;
		mode: SpanParameters['mode'];
		reason: string;
	}>[];
	spanBearings?: readonly Readonly<{
		id: string;
		axis: readonly [number, number];
		bearings: readonly Readonly<{ joint: string; patchM: readonly Vec3[] }>[];
	}>[];
	openings: readonly Readonly<{
		id: string;
		host: BodyFaceRef;
		kind: BodyOpeningKind | HollowKind | 'pierce';
		rimM: readonly Vec3[];
		bayAxisM: readonly [Vec3, Vec3];
		group: string;
	}>[];
	datums: readonly Readonly<{ body: string; level: number; elevationM: number }>[];
	links: readonly Readonly<{
		id: string;
		role: SpanParameters['mode'] | 'support';
		ends: readonly [PortRef, PortRef];
		contactsM: readonly [Vec3, Vec3];
		/** Resolved apertures used by the span before cutting its landings. */
		endPorts?: readonly [ModulePort, ModulePort];
	}>[];
}>;

export type ResolvedBodySpan = Readonly<{
	owner: string;
	link: BodyModelGeometry['links'][number];
	axis: readonly [number, number];
	material: NonNullable<BodyModelGeometry['spanSolids']>;
	supports: readonly ResolvedSpanSupport[];
}>;
