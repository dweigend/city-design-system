import type { GraphDoc, GraphInputs } from '$lib/core/dataflow';
import type { Drawable } from '$lib/scene/surface';
import type { GraphEditorChange, GraphEditorDiagnostic } from '$lib/ui/graph-editor';
import type { CameraRay, ViewFit } from '$lib/scene/stage';
import type { Bounds3, Vec3 } from '$lib/core/geometry';
import type { BodyFrameParameters, BodyPlacementParameters } from '$lib/domain/module-body';
import type { ParcelSubdivision } from '$lib/world/architecture-site';
import type { StudyParameters } from './study-graph';
import type { StudySessions } from './study-inputs';
import type { WireShape } from '../../_inspector/geometry-codec';

/** A numeric edit of one parameter on an authored graph node. */
export type StudyLimitEdit = Readonly<{
	target: Readonly<{ nodeId: string; parameterId: string }>;
	startValue: number;
	targetValue: number;
	step: number;
}>;

/** One revisioned sandbox request. Bindings carry their own revisions for graph caching. */
type DocumentRequest = Readonly<{
	revision: number;
	doc: GraphDoc;
	bindings: GraphInputs;
	session?: never;
}> &
	(
		| Readonly<{ intent: 'run' }>
		| Readonly<{ intent: 'limit'; edit: StudyLimitEdit }>
		| Readonly<{ intent: 'house'; seed: string }>
	);

export type StudySessionRequest = Readonly<{
	revision: number;
	intent: 'session';
	session: Readonly<{
		actions: readonly Readonly<{ id: number; action: StudyAction }>[];
		view: StudyDisplay;
		drawRevision?: number;
		restore?: StudyCheckpoint;
	}>;
}>;

export type StudyRequest = DocumentRequest | StudySessionRequest;

/** Cancel a pending revision by sending its number. */
export type StudyCommand = StudyRequest | Readonly<{ cancel: number }>;

/** Mesh buffers can be transferred by postMessage's transfer list. */
export type StudyWireDrawable = Omit<Drawable, 'shape'> & {
	readonly shape: WireShape;
	readonly shapeKey: number;
};

/** A worker reply echoes the request revision so the caller can discard stale results. */
export type StudyReply = Readonly<{
	revision: number;
	appliedActionId: number;
	checkpoint?: StudyCheckpoint;
}> &
	(
		| Readonly<{
				ok: true;
				drawList: readonly StudyWireDrawable[];
				limitedValue?: number;
				snapshot?: StudySnapshot;
				retainDrawList?: true;
				diagnostic: GraphEditorDiagnostic | null;
		  }>
		| Readonly<{ ok: false; drawList: readonly []; diagnostic: GraphEditorDiagnostic }>
	);

export type StudyDisplay = Readonly<{ guide: boolean; tool: 'module' | 'connection' }>;

type StudyParameterAction = {
	[K in keyof StudyParameters]-?: Readonly<{
		kind: 'parameter';
		key: K;
		value: StudyParameters[K];
	}>;
}[keyof StudyParameters];

export type StudyAction =
	| StudyParameterAction
	| Readonly<{ kind: 'house'; seed: string }>
	| Readonly<{ kind: 'limit'; edit: StudyLimitEdit }>
	| Readonly<{ kind: 'graph-edit'; change: GraphEditorChange }>
	| Readonly<{ kind: 'doc'; doc: GraphDoc }>
	| Readonly<{
			kind: 'pick';
			ray: CameraRay;
			tool: StudyDisplay['tool'];
			displayedRevision: number;
	  }>
	| Readonly<{ kind: 'grid' | 'subdivision' | 'lattice'; value: string | number }>
	| Readonly<{ kind: 'storeys'; value: number }>
	| Readonly<{ kind: 'growth'; value: boolean }>
	| Readonly<{ kind: 'reset' }>;

export type StudySessionState = Readonly<{
	doc?: GraphDoc;
	grid: string;
	subdivision: ParcelSubdivision | 'none';
	seed?: number;
	sessions?: StudySessions;
}>;

export type StudyCheckpoint = Readonly<{
	state: StudySessionState;
	view: StudyDisplay;
	appliedActionId: number;
	drawRevision: number;
}>;

export type StudySnapshot = Readonly<{
	drawRevision: number;
	doc: GraphDoc;
	effectiveDoc: GraphDoc;
	canonicalDoc: GraphDoc;
	grid: string;
	subdivision: ParcelSubdivision | 'none';
	canSubdivide: boolean;
	parameters: StudyParameters;
	storeyCap: number;
	bodyId?: string;
	bodyShape: Omit<BodyPlacementParameters, 'body'>;
	bodyFrame?: BodyFrameParameters;
	preview?: Readonly<{
		bounds: Bounds3;
		pivot: Vec3;
		parentYaw: number;
		bodyYaw: number;
		ids: readonly string[];
	}>;
	graphNodes?: Readonly<Record<string, unknown>>;
	appliedSeed?: number;
	fit: ViewFit;
}>;
