<script lang="ts">
	import { useNodesInitialized, useSvelteFlow } from '@xyflow/svelte';
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/graph-editor';
	import { IconButton } from '../icon-button';
	import { Select } from '../select';
	import type { GraphEditorChange, GraphEditorPaletteEntry } from './types';
	import { readStartViewport } from './view';

	let {
		selectedEdge,
		selected,
		canvas,
		palette,
		portalTo,
		onChange,
		actions
	}: {
		selectedEdge?: string;
		selected?: string;
		/** The flow pane, whose size frames the first view. */
		canvas?: HTMLElement;
		palette: readonly GraphEditorPaletteEntry[];
		portalTo?: string | Element;
		onChange: (change: GraphEditorChange) => void;
		actions?: Snippet;
	} = $props();

	const flow = useSvelteFlow();
	const duration = defaults.zoomDurationMs;
	const initialized = useNodesInitialized();
	let framed = false;
	let op = $state('');
	const items = $derived(palette.map(({ op: value, label }) => ({ value, label })));

	// The first view keeps node text legible, so a large graph opens at its start instead of tiny.
	$effect(() => {
		if (framed || !initialized.current || !canvas) return;
		framed = true;
		const bounds = flow.getNodesBounds(flow.getNodes());
		const panel = { width: canvas.clientWidth, height: canvas.clientHeight };
		void flow.setViewport(readStartViewport(bounds, panel));
	});

	/** A new node lands in free space just right of the graph, level with the middle of the
	 * visible pane, and the view moves to show it. */
	function add() {
		if (!op || !canvas) return;
		const box = canvas.getBoundingClientRect();
		const half = /* Exact arithmetic: the middle of the pane. */ 0.5;
		const middle = flow.screenToFlowPosition({
			x: box.left + box.width * half,
			y: box.top + box.height * half
		});
		const nodes = flow.getNodes();
		const bounds = nodes.length ? flow.getNodesBounds(nodes) : undefined;
		const position = {
			x: bounds ? bounds.x + bounds.width + defaults.addGapPx : middle.x,
			y: middle.y
		};
		onChange({ kind: 'add', op, position });
		void flow.setCenter(position.x, position.y, { zoom: flow.getZoom(), duration });
	}
</script>

<div class="cluster graph-editor-toolbar" role="toolbar" aria-label="Graph view">
	{@render actions?.()}
	{#if items.length}
		<span class="graph-editor-palette">
			<Select label="Operation" {items} bind:value={op} {portalTo} />
			<IconButton icon="plus" label="Add node" disabled={!op} onclick={add} />
		</span>
	{/if}
	<span class="graph-editor-toolbar-gap"></span>
	<IconButton
		icon="trash"
		label="Delete selected node"
		disabled={!selected}
		onclick={() => selected && onChange({ kind: 'delete', nodeId: selected })}
	/>
	<IconButton
		icon="unlink"
		label="Disconnect selected edge"
		disabled={!selectedEdge}
		onclick={() => selectedEdge && onChange({ kind: 'disconnect', edgeId: selectedEdge })}
	/>
	<IconButton icon="zoom-out" label="Zoom out" onclick={() => void flow.zoomOut({ duration })} />
	<IconButton icon="zoom-in" label="Zoom in" onclick={() => void flow.zoomIn({ duration })} />
	<IconButton
		icon="scan"
		label="Fit graph"
		onclick={() => void flow.fitView({ duration, padding: defaults.fitPaddingPx })}
	/>
</div>
