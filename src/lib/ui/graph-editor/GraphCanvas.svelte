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
</script>

<SvelteFlowProvider>
	<GraphControls
		{selectedEdge}
		{actions}
		onDisconnect={(edgeId: string) => onChange({ kind: 'disconnect', edgeId })}
	/>
	<div class="graph-editor-canvas" aria-label={label}>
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
			onnodeclick={({ node }) => onChange({ kind: 'select', nodeId: node.id })}
			onnodedragstop={({ targetNode }) =>
				targetNode &&
				onChange({ kind: 'move', nodeId: targetNode.id, position: { ...targetNode.position } })}
			onedgeclick={({ edge }) => (selectedEdge = edge.id)}
			onpaneclick={() => {
				selectedEdge = undefined;
				onChange({ kind: 'select' });
			}}
		/>
	</div>
</SvelteFlowProvider>
