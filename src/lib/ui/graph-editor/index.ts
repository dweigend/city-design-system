/** Module: Edits a typed node graph with ports, wires, parameters and inline diagnostics. */
/** Mounts a browser-only graph editor, for example <GraphEditor label="Pipeline" {nodes} {edges} {onChange} />. */
export { default as GraphEditor } from './GraphEditor.svelte';

export {
	/** Places unpositioned nodes by rank and attaches diagnostics to their node, port or edge. */
	readGraphEditorView,
	/** Names where a diagnostic sits by node labels and ports, for example `total.b`. */
	readDiagnosticAddress,
	/** Frames a graph in a panel: whole when it fits at a readable zoom, otherwise from its start. */
	readStartViewport,
	/** The readable reason a wire may not run between two ports, or undefined when it may. */
	readConnectionIssue
} from './view';

export type {
	/** A node with its typed ports, optional position and editable parameters. */
	GraphEditorNode,
	/** A typed input or output handle of a node. */
	GraphEditorPort,
	/** An editable boolean, number or choice parameter of a node. */
	GraphEditorParameter,
	/** A wire from an output port to an input port. */
	GraphEditorEdge,
	/** A node and port pair. */
	GraphEditorEndpoint,
	/** A declared message, addressed to a node, port or edge when known. */
	GraphEditorDiagnostic,
	/** A move, connect, reconnect, disconnect, add, delete, select or parameter edit. */
	GraphEditorChange,
	/** An operation the reader can add from the palette. */
	GraphEditorPaletteEntry,
	/** A point in flow coordinates. */
	GraphEditorPosition,
	/** Placed nodes, annotated edges and unaddressed diagnostics. */
	GraphEditorView
} from './types';
