<script lang="ts">
	import {
		SvelteFlow,
		SvelteFlowProvider,
		type Connection,
		type Edge,
		type Node
	} from '@xyflow/svelte';
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/graph-editor';
	import GraphControls from './GraphControls.svelte';
	import GraphNode from './GraphNode.svelte';
	import type { GraphEditorChange, GraphEditorNodeView, GraphEditorView } from './types';

	type FlowNode = Node<{ node: GraphEditorNodeView }, 'graph'>;

	let {
		view,
		selected,
		label,
		onChange,
		actions
	}: {
		view: GraphEditorView;
		selected?: string;
		label: string;
		onChange: (change: GraphEditorChange) => void;
		actions?: Snippet;
	} = $props();

	const nodeTypes = { graph: GraphNode };
	let selectedEdge = $state<string>();
	let nodes = $state.raw<FlowNode[]>([]);
	let edges = $state.raw<Edge[]>([]);

	$effect.pre(() => {
		nodes = view.nodes.map((node) => ({
			id: node.id,
			type: 'graph',
			position: node.position,
			data: { node },
			selected: node.id === selected,
			deletable: false,
			ariaLabel: `${node.label} node`
		}));
	});

	$effect.pre(() => {
		if (selectedEdge && !view.edges.some(({ id }) => id === selectedEdge)) selectedEdge = undefined;
		edges = view.edges.map((edge) => ({
			id: edge.id,
			source: edge.from.node,
			sourceHandle: edge.from.port,
			target: edge.to.node,
			targetHandle: edge.to.port,
			selected: edge.id === selectedEdge,
			class: edge.status === 'error' ? 'graph-edge-error' : undefined,
			ariaLabel: `${edge.from.node} ${edge.from.port} to ${edge.to.node} ${edge.to.port}`
		}));
	});

	function connect({ source, sourceHandle, target, targetHandle }: Connection) {
		if (sourceHandle && targetHandle)
			onChange({
				kind: 'connect',
				from: { node: source, port: sourceHandle },
				to: { node: target, port: targetHandle }
			});
		// The owner adds the edge to its document, which flows back through the view.
		return null;
	}

	function disconnect({ edges: deleted }: { edges: Edge[] }) {
		for (const { id } of deleted) onChange({ kind: 'disconnect', edgeId: id });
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
	<GraphControls
		{selectedEdge}
		{actions}
		onDisconnect={(edgeId: string) => onChange({ kind: 'disconnect', edgeId })}
	/>
	<div class="graph-editor-canvas" aria-label={label} bind:this={canvas}>
		<SvelteFlow
			bind:nodes
			bind:edges
			{nodeTypes}
			fitView
			fitViewOptions={{ padding: defaults.fitPaddingPx }}
			minZoom={defaults.minZoom}
			maxZoom={defaults.maxZoom}
			proOptions={{ hideAttribution: true }}
			onbeforeconnect={connect}
			onbeforedelete={disconnect}
			onselectionchange={select}
			onnodedragstop={reportMoves}
		/>
	</div>
</SvelteFlowProvider>
