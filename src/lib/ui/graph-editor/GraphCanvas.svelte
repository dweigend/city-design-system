<script lang="ts">
	import {
		SvelteFlow,
		SvelteFlowProvider,
		type Connection,
		type Edge,
		type Node,
		type OnConnectEnd
	} from '@xyflow/svelte';
	import { untrack, type Snippet } from 'svelte';
	import { defaults } from '../../../config/graph-editor';
	import GraphControls from './GraphControls.svelte';
	import GraphEdge from './GraphEdge.svelte';
	import GraphNode from './GraphNode.svelte';
	import type {
		GraphEditorChange,
		GraphEditorEndpoint,
		GraphEditorNodeView,
		GraphEditorPaletteEntry,
		GraphEditorView
	} from './types';
	import { readConnectionIssue } from './view';

	type FlowNode = Node<{ node: GraphEditorNodeView }, 'graph'>;

	let {
		view,
		selected,
		label,
		palette = [],
		portalTo,
		onChange,
		onRefuse,
		actions
	}: {
		view: GraphEditorView;
		selected?: string;
		label: string;
		palette?: readonly GraphEditorPaletteEntry[];
		portalTo?: string | Element;
		onChange: (change: GraphEditorChange) => void;
		/** Receives the readable reason a wire was refused. */
		onRefuse: (message: string) => void;
		actions?: Snippet;
	} = $props();

	const nodeTypes = { graph: GraphNode };
	const edgeTypes = { graph: GraphEdge };
	let selectedEdge = $state<string>();
	/** The wire whose end is being dragged to another port. */
	let moving: string | undefined;
	let nodes = $state.raw<FlowNode[]>([]);
	let edges = $state.raw<Edge[]>([]);

	$effect.pre(() => {
		nodes = view.nodes.map((node) => ({
			id: node.id,
			type: 'graph',
			position: node.position,
			data: { node },
			// The flow keeps its own selection; rebuilding on a selection change would end a drag.
			selected: untrack(() => node.id === selected),
			ariaLabel: `${node.label} node`
		}));
	});

	$effect.pre(() => {
		if (selectedEdge && !view.edges.some(({ id }) => id === selectedEdge)) selectedEdge = undefined;
		const labelOf = (id: string) => view.nodes.find((node) => node.id === id)?.label ?? id;
		edges = view.edges.map((edge) => ({
			id: edge.id,
			type: 'graph',
			source: edge.from.node,
			sourceHandle: edge.from.port,
			target: edge.to.node,
			targetHandle: edge.to.port,
			selected: edge.id === selectedEdge,
			class: edge.status === 'error' ? 'graph-edge-error' : undefined,
			ariaLabel: `${labelOf(edge.from.node)} ${edge.from.port} to ${labelOf(edge.to.node)} ${edge.to.port}`
		}));
	});

	function ends({
		source,
		sourceHandle,
		target,
		targetHandle
	}: Pick<Connection, 'source' | 'target'> &
		Partial<Pick<Connection, 'sourceHandle' | 'targetHandle'>>) {
		if (!sourceHandle || !targetHandle) return undefined;
		const from: GraphEditorEndpoint = { node: source, port: sourceHandle };
		const to: GraphEditorEndpoint = { node: target, port: targetHandle };
		return { from, to };
	}

	function issue(connection: Connection) {
		const wire = ends(connection);
		return wire
			? readConnectionIssue(view.nodes, view.edges, wire.from, wire.to, moving)
			: 'Connect an output to an input.';
	}

	function connect(connection: Connection) {
		const wire = ends(connection);
		if (wire) onChange({ kind: 'connect', ...wire });
		// The owner adds the edge to its document, which flows back through the view.
		return null;
	}

	function reconnect(edge: Edge, old: Edge) {
		const wire = ends(edge);
		if (wire) onChange({ kind: 'reconnect', edgeId: old.id, ...wire });
		return null;
	}

	/** A refused drop names its reason, whichever end the reader dragged from. */
	function explain(state: Parameters<OnConnectEnd>[1]) {
		moving = undefined;
		const { fromHandle, toHandle } = state;
		if (state.isValid !== false || !fromHandle || !toHandle) return;
		const [source, target] =
			fromHandle.type === 'source' ? [fromHandle, toHandle] : [toHandle, fromHandle];
		const reason = issue({
			source: source.nodeId,
			sourceHandle: source.id ?? null,
			target: target.nodeId,
			targetHandle: target.id ?? null
		});
		if (reason) onRefuse(reason);
	}

	/** Deleting a node removes its wires with it; deleting a wire only disconnects it. */
	function remove({ nodes: chosen, edges: wires }: { nodes: Node[]; edges: Edge[] }) {
		const gone = new Set(chosen.map(({ id }) => id));
		for (const { id } of chosen) onChange({ kind: 'delete', nodeId: id });
		for (const { id, source, target } of wires)
			if (!gone.has(source) && !gone.has(target)) onChange({ kind: 'disconnect', edgeId: id });
		return Promise.resolve(false);
	}

	/** Mouse clicks, Enter on a focused node and pane clicks all change the flow's selection. */
	function select({ nodes: chosen, edges: wires }: { nodes: Node[]; edges: Edge[] }) {
		selectedEdge = wires[0]?.id;
		const nodeId = chosen[0]?.id;
		if (nodeId !== selected) onChange({ kind: 'select', nodeId });
	}

	/** Reports every node the flow moved, whether by a mouse drag or by arrow keys. */
	function reportMoves() {
		const placed = new Map(view.nodes.map(({ id, position }) => [id, position]));
		for (const { id, position } of nodes) {
			const before = placed.get(id);
			if (before && (before.x !== position.x || before.y !== position.y))
				onChange({ kind: 'move', nodeId: id, position: { x: position.x, y: position.y } });
		}
	}

	let canvas = $state<HTMLElement>();
	$effect(() => {
		// Arrow keys move selected nodes inside the flow; the move is final when the key is released.
		const release = (event: KeyboardEvent) => {
			if (event.key.startsWith('Arrow')) reportMoves();
		};
		canvas?.addEventListener('keyup', release);
		return () => canvas?.removeEventListener('keyup', release);
	});
</script>

<SvelteFlowProvider>
	<GraphControls {selectedEdge} {selected} {canvas} {palette} {portalTo} {actions} {onChange} />
	<div class="graph-editor-canvas" aria-label={label} bind:this={canvas}>
		<SvelteFlow
			bind:nodes
			bind:edges
			{nodeTypes}
			{edgeTypes}
			minZoom={defaults.minZoom}
			maxZoom={defaults.maxZoom}
			deleteKey={['Backspace', 'Delete']}
			proOptions={{ hideAttribution: true }}
			isValidConnection={(connection) => issue(connection as Connection) === undefined}
			onbeforeconnect={connect}
			onbeforereconnect={reconnect}
			onreconnectstart={(_, edge) => (moving = edge.id)}
			onconnectend={(_, state) => explain(state)}
			onbeforedelete={remove}
			onselectionchange={select}
			onnodedragstop={reportMoves}
		/>
	</div>
</SvelteFlowProvider>
