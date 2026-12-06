import type { GraphDoc, GraphInputs } from '$lib/core/dataflow';
import type { Drawable } from '$lib/scene/surface';
import type { GraphEditorDiagnostic } from '$lib/ui/graph-editor';
import type { WireShape } from '../../_inspector/geometry-codec';

/** A numeric edit of one parameter on an authored graph node. */
export type StudyLimitEdit = Readonly<{
	target: Readonly<{ nodeId: string; parameterId: string }>;
	startValue: number;
	targetValue: number;
	step: number;
}>;

/** One revisioned sandbox request. Bindings carry their own revisions for graph caching. */
export type StudyRequest = Readonly<{
	revision: number;
	doc: GraphDoc;
	bindings: GraphInputs;
}> &
	(
		| Readonly<{ intent: 'run' }>
		| Readonly<{ intent: 'limit'; edit: StudyLimitEdit }>
		| Readonly<{ intent: 'house'; seed: string }>
	);

/** Cancel a pending revision by sending its number. */
export type StudyCommand = StudyRequest | Readonly<{ cancel: number }>;

/** Mesh buffers can be transferred by postMessage's transfer list. */
export type StudyWireDrawable = Omit<Drawable, 'shape'> & { readonly shape: WireShape };

/** A worker reply echoes the request revision so the caller can discard stale results. */
export type StudyReply = Readonly<{ revision: number }> &
	(
		| Readonly<{
				ok: true;
				drawList: readonly StudyWireDrawable[];
				limitedValue?: number;
				diagnostic: GraphEditorDiagnostic | null;
		  }>
		| Readonly<{ ok: false; drawList: readonly []; diagnostic: GraphEditorDiagnostic }>
	);
