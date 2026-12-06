<script lang="ts">
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import type { StudyView, StudySandboxView } from './study-view.svelte';

	let {
		view,
		drawables,
		fit,
		onGroundPointer,
		settingsOpen,
		setSettingsOpen,
		graphOpen,
		graph,
		quick,
		primary,
		sections
	}: StudySandboxView & { view: StudyView } = $props();
</script>

<DemoShell
	heroLabel="Module study"
	bind:view={view.view}
	bind:settingsOpen={() => settingsOpen, setSettingsOpen}
	openSections={['grid', 'body']}
	{quick}
	{primary}
	{sections}
>
	{#snippet stage(portalTo: HTMLElement | undefined, quickBar: Snippet | undefined)}
		<div class="module-graph-split" data-graph-open={graphOpen || undefined}>
			<StageViewer
				{drawables}
				view={view.view}
				display={view.display}
				{fit}
				flushOnShow
				dragSlopPx={defaults.clickSlopPx}
				{onGroundPointer}
				label="Module bodies, their connections and the structure that carries them"
			/>
			{@render quickBar?.()}
			{@render graph(portalTo)}
		</div>
	{/snippet}
</DemoShell>
