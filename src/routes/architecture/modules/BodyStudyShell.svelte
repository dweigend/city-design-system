<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { BodyStudyGraph } from './body-study-graph.svelte';
	import type { View } from '$lib/scene/stage';
	import { IconButton } from '$lib/ui/icon-button';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StudyGraphView from './StudyGraphView.svelte';

	let {
		graph,
		heroLabel,
		model,
		openSections,
		sections,
		view = $bindable<View>('iso')
	}: {
		graph: BodyStudyGraph;
		heroLabel: string;
		model: Snippet;
		openSections?: readonly string[];
		sections?: Snippet<[HTMLElement | undefined]>;
		view?: View;
	} = $props();

	let panel = $state<'graph' | 'settings'>();
	const graphOpen = $derived(panel === 'graph' && graph.doc !== undefined);

	function toggleGraph() {
		panel = graphOpen ? undefined : 'graph';
	}
</script>

{#snippet graphToggle()}
	{#if graph.doc}
		<IconButton
			icon="workflow"
			label={graphOpen ? 'Hide graph' : 'Show graph'}
			expanded={graphOpen}
			onclick={toggleGraph}
		/>
	{/if}
{/snippet}

<DemoShell
	{heroLabel}
	{openSections}
	{sections}
	bind:view
	bind:settingsOpen={() => panel === 'settings', (open) => (panel = open ? 'settings' : undefined)}
>
	{#snippet stage(portalTo, quickBar)}
		<div class:module-graph-split={graphOpen} data-graph-open={graphOpen || undefined}>
			<div data-fullscreen={portalTo ? true : undefined}>
				{@render model()}
				{@render quickBar?.()}
			</div>
			{#if graphOpen}<StudyGraphView {graph} {portalTo} />{/if}
		</div>
	{/snippet}
	{#snippet quick()}{@render graphToggle()}{/snippet}
	{#snippet primary()}<span class="quick-bar-twin">{@render graphToggle()}</span>{/snippet}
</DemoShell>
