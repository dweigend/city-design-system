<script lang="ts">
	import { useSvelteFlow } from '@xyflow/svelte';
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/graph-editor';
	import { IconButton } from '../icon-button';

	let {
		selectedEdge,
		onDisconnect,
		actions
	}: {
		selectedEdge?: string;
		onDisconnect: (edgeId: string) => void;
		actions?: Snippet;
	} = $props();

	const flow = useSvelteFlow();
	const duration = defaults.zoomDurationMs;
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
