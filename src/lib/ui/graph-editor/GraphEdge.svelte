<script lang="ts">
	import { BaseEdge, EdgeReconnectAnchor, getBezierPath, type EdgeProps } from '@xyflow/svelte';

	let {
		sourceX,
		sourceY,
		sourcePosition,
		targetX,
		targetY,
		targetPosition,
		selected,
		markerEnd,
		interactionWidth
	}: EdgeProps = $props();

	let reconnecting = $state(false);
	const [path] = $derived(
		getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
	);
</script>

{#if !reconnecting}
	<BaseEdge {path} {markerEnd} {interactionWidth} />
{/if}
<!-- A selected wire shows grips at both ends; dragging one moves that end to another port. -->
{#if selected}
	<EdgeReconnectAnchor
		bind:reconnecting
		type="source"
		position={{ x: sourceX, y: sourceY }}
		class="graph-edge-grip"
	/>
	<EdgeReconnectAnchor
		bind:reconnecting
		type="target"
		position={{ x: targetX, y: targetY }}
		class="graph-edge-grip"
	/>
{/if}
