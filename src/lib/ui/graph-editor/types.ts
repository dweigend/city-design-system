/** A point in flow coordinates, in CSS pixels at zoom 1. */
export type GraphEditorPosition = Readonly<{ x: number; y: number }>;

/** A typed input or output handle of a node. Ports without a kind accept any kind. */
export type GraphEditorPort = Readonly<{
	name: string;
	kind?: string;
	optional?: boolean;
}>;

/** An editable node parameter, shown in the node and edited in the inspector. */
export type GraphEditorParameter = Readonly<{ id: string; label: string }> &
	(
		| Readonly<{ kind: 'boolean'; value: boolean }>
		| Readonly<{
				kind: 'number';
				value: number;
				min: number;
				max: number;
				step: number;
				unit?: string;
		  }>
		| Readonly<{
				kind: 'choice';
				value: string;
				options: readonly Readonly<{ value: string; label: string }>[];
		  }>
	);

/** One node of the edited graph. An `input` node binds an external value and has only outputs. */
export type GraphEditorNode = Readonly<{
	id: string;
	label: string;
	description?: string;
	/** The operation or value kind shown as a badge. */
	op: string;
	role?: 'operation' | 'input';
	position?: GraphEditorPosition;
	inputs: readonly GraphEditorPort[];
	outputs: readonly GraphEditorPort[];
	parameters?: readonly GraphEditorParameter[];
	/** The node feeds no result of the graph, so its owner does not evaluate it. */
	idle?: boolean;
}>;

/** An operation the reader can add from the palette. */
export type GraphEditorPaletteEntry = Readonly<{ op: string; label: string }>;

/** A port of a node. */
export type GraphEditorEndpoint = Readonly<{ node: string; port: string }>;

/** A wire from an output port to an input port. */
export type GraphEditorEdge = Readonly<{
	id: string;
	from: GraphEditorEndpoint;
	to: GraphEditorEndpoint;
}>;

/** A declared validation or runtime message, addressed to a node, port or edge when known. */
export type GraphEditorDiagnostic = Readonly<{
	message: string;
	code?: string;
	nodeId?: string;
	edgeId?: string;
	port?: string;
}>;

/** An edit requested by the reader. The owner applies it to its document. */
export type GraphEditorChange =
	| Readonly<{ kind: 'move'; nodeId: string; position: GraphEditorPosition }>
	| Readonly<{ kind: 'connect'; from: GraphEditorEndpoint; to: GraphEditorEndpoint }>
	| Readonly<{ kind: 'disconnect'; edgeId: string }>
	| Readonly<{
			kind: 'reconnect';
			edgeId: string;
			from: GraphEditorEndpoint;
			to: GraphEditorEndpoint;
	  }>
	| Readonly<{ kind: 'add'; op: string; position?: GraphEditorPosition }>
	| Readonly<{ kind: 'delete'; nodeId: string }>
	| Readonly<{ kind: 'select'; nodeId?: string }>
	| Readonly<{
			kind: 'parameter';
			nodeId: string;
			parameterId: string;
			value: string | boolean | number;
	  }>;

/** A node placed for display, with its diagnostics and the names of ports that carry one. */
export type GraphEditorNodeView = GraphEditorNode &
	Readonly<{
		position: GraphEditorPosition;
		status: 'ok' | 'error';
		messages: readonly string[];
		portIssues: readonly string[];
	}>;

/** An edge with its diagnostics. */
export type GraphEditorEdgeView = GraphEditorEdge &
	Readonly<{ status: 'ok' | 'error'; messages: readonly string[] }>;

/** Placed nodes, annotated edges and the diagnostics that address neither. */
export type GraphEditorView = Readonly<{
	nodes: readonly GraphEditorNodeView[];
	edges: readonly GraphEditorEdgeView[];
	general: readonly GraphEditorDiagnostic[];
}>;
