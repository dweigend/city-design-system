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
	outerM: readonly Vec3[];
	holesM: readonly (readonly Vec3[])[];
}>;

/** Headless geometry and design references consumed by projections and acceptance checks. */
export type BodyModelGeometry = Readonly<{
	slots: readonly string[];
	faces: readonly TaggedBodyFace[];
	ports: readonly ModulePort[];
	cutPorts: readonly CutPortRecord[];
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
