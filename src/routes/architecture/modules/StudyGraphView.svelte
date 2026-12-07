<script lang="ts">
	import type { GraphDoc } from '$lib/core/dataflow';
	import type { BodyStudyGraph } from './body-study-graph.svelte';

	let { graph, portalTo }: { graph: BodyStudyGraph; portalTo?: HTMLElement } = $props();

	const panel = import('./GraphPanel.svelte');
	const canonical = $derived(graph.canonicalDoc);
	const inputs = $derived(
		(canonical?.inputs ?? []).map(({ id, kind }) => ({ id, kind: kind ?? id }))
	);
</script>

{#snippet status(message: string)}
	<div class="module-graph-panel">
		<section class="graph-editor" aria-label="Architecture pipeline">
			<p class="graph-editor-status small" role="status">{message}</p>
		</section>
	</div>
{/snippet}

{#await panel}
	{@render status('Loading graph…')}
{:then { default: GraphPanel }}
	{#if graph.doc && canonical}
		<GraphPanel
			doc={graph.doc}
			{canonical}
			{inputs}
			results={graph.run?.graphNodes}
			diagnostics={graph.diagnostics}
			inputControls={{}}
			choices={{}}
			validate={(next: GraphDoc) => graph.isValid(next)}
			onDoc={(next: GraphDoc) => graph.setDoc(next)}
			{portalTo}
		/>
	{/if}
{:catch}
	{@render status('Could not load the graph editor.')}
{/await}
