<script lang="ts">
	import { useNodesInitialized, useSvelteFlow } from '@xyflow/svelte';
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/graph-editor';
	import { IconButton } from '../icon-button';
	import { readStartViewport } from './view';

	let {
		selectedEdge,
		canvas,
		onDisconnect,
		actions
	}: {
		selectedEdge?: string;
		/** The flow pane, whose size frames the first view. */
		canvas?: HTMLElement;
		onDisconnect: (edgeId: string) => void;
		actions?: Snippet;
	} = $props();

	const flow = useSvelteFlow();
	const duration = defaults.zoomDurationMs;
	const initialized = useNodesInitialized();
	let framed = false;

	// The first view keeps node text legible, so a large graph opens at its start instead of tiny.
	$effect(() => {
		if (framed || !initialized.current || !canvas) return;
		framed = true;
		const bounds = flow.getNodesBounds(flow.getNodes());
		const panel = { width: canvas.clientWidth, height: canvas.clientHeight };
		void flow.setViewport(readStartViewport(bounds, panel));
	});
</script>

<div class="cluster graph-editor-toolbar" role="toolbar" aria-label="Graph view">
	{@render actions?.()}
	<span class="graph-editor-toolbar-gap"></span>
	<IconButton
		icon="unlink"
		label="Disconnect selected edge"
		disabled={!selectedEdge}
		onclick={() => selectedEdge && onDisconnect(selectedEdge)}
	/>
	<IconButton icon="zoom-out" label="Zoom out" onclick={() => void flow.zoomOut({ duration })} />
	<IconButton icon="zoom-in" label="Zoom in" onclick={() => void flow.zoomIn({ duration })} />
	<IconButton
		icon="scan"
		label="Fit graph"
		onclick={() => void flow.fitView({ duration, padding: defaults.fitPaddingPx })}
	/>
</div>
