import type { Part } from '../../core/object';
import type { ResolvedSpanSupport } from './span-supports';
import type { GraphNode } from '../../core/dataflow';
import type { Vec3 } from '../../core/geometry';
import type {
	BodyFaceRef,
	BodyFrameParameters,
	BodyInsertParameters,
	BodyOpeningParameters,
	BodyPlacementParameters,
	BodyShellParameters,
	CutPortRecord,
	ModulePort,
	SinkSolid,
	PortRef
} from '../../domain/module-body';
import type { SpanParameters, SupportParameters } from '../../domain/module-connection';

type Parameters = {
	'body-placement': BodyPlacementParameters;
	'body-frame': BodyFrameParameters;
	'body-insert': BodyInsertParameters;
	'body-span': SpanParameters;
	'body-support': SupportParameters;
	'body-shell': BodyShellParameters;
	'body-opening': BodyOpeningParameters;
};

/** Serializable dataflow invocation with operation-specific versioned parameters. */
export type BodyModelNode = {
	[K in keyof Parameters]: Omit<GraphNode, 'op' | 'params'> &
		Readonly<{
			op: K;
			params: Parameters[K] & Readonly<{ version: 'body-model/1' }>;
		}>;
}[keyof Parameters];

/** One measured planar surface in world metres with ordered outer and hole loops. */
export type TaggedBodyFace = Readonly<{
	id: BodyFaceRef;
	slot: string;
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
	slots: readonly string[];
	faces: readonly TaggedBodyFace[];
	ports: readonly ModulePort[];
	cutPorts: readonly CutPortRecord[];
	/** End seats of fitted raised gangways in the frame study. */
	gangwayEndBearings?: readonly Part[];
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
		kind: BodyOpeningParameters['kind'] | 'pierce';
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
	}>[];
}>;

export type ResolvedBodySpan = Readonly<{
	owner: string;
	link: BodyModelGeometry['links'][number];
	axis: readonly [number, number];
	material: NonNullable<BodyModelGeometry['spanSolids']>;
	supports: readonly ResolvedSpanSupport[];
}>;
