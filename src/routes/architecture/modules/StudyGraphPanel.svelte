<script lang="ts">
	import type { GraphDoc } from '$lib/core/dataflow';
	import type { InspectorControl } from '$lib/ui/inspector';
	import type { ParameterChoices } from './study-graph';
	import { studyInputs, type ModuleStudy } from './study-model.svelte';

	let {
		study,
		graphPanel,
		inputControls,
		choices,
		portalTo
	}: {
		study: ModuleStudy;
		graphPanel?: Promise<typeof import('./GraphPanel.svelte')>;
		inputControls: Readonly<Record<string, readonly InspectorControl[]>>;
		choices: ParameterChoices;
		portalTo?: HTMLElement;
	} = $props();
</script>

{#snippet graphStatus(message: string)}
	<div class="module-graph-panel">
		<section class="graph-editor" aria-label="Architecture pipeline">
			<p class="graph-editor-status small" role="status">{message}</p>
		</section>
		<p class="small module-graph-status" role="status"></p>
	</div>
{/snippet}

{#if graphPanel}
	{#await graphPanel}
		{@render graphStatus('Loading graph…')}
	{:then { default: GraphPanel }}
		<GraphPanel
			doc={study.effectiveDoc}
			canonical={study.canonicalDoc}
			inputs={studyInputs}
			diagnostics={study.diagnostics}
			results={study.graphNodes}
			{inputControls}
			{choices}
			storeyCap={study.storeyCap}
			validate={(next: GraphDoc) => study.isValid(next)}
			{portalTo}
			onDoc={(next: GraphDoc) => study.setDoc(next)}
		/>
	{:catch}
		{@render graphStatus('Could not load the graph editor.')}
	{/await}
{:else}
	{@render graphStatus('Could not load the graph editor.')}
{/if}
