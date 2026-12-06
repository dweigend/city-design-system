<script lang="ts">
	import { page } from '$app/state';
	import { paintBodyContrast } from '$lib/scene/architecture-projection';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import type { Snippet } from 'svelte';
	import { defaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import {
		displayOptions,
		readStudyDisplay,
		readStudyScheme,
		schemeOptions
	} from './study-display';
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
		sections: sandboxSections
	}: StudySandboxView & { view: StudyView } = $props();

	const painted = $derived(paintBodyContrast(drawables));

	$effect.pre(() => view.setSearchParams(page.url.searchParams));
	$effect(() => {
		const scheme = view.scheme;
		const root = document.documentElement;
		root.dataset.scheme = scheme;
		return () => {
			if (root.dataset.scheme === scheme) delete root.dataset.scheme;
		};
	});
</script>

<DemoShell
	heroLabel="Module study"
	bind:view={view.view}
	bind:settingsOpen={() => settingsOpen, setSettingsOpen}
	openSections={['display', 'grid', 'body']}
	{quick}
	{primary}
>
	{#snippet sections(portalTo: HTMLElement | undefined)}
		<SidebarSection value="display" label="Display">
			<ToggleGroup
				label="Render mode"
				items={displayOptions}
				bind:value={() => view.display, (value: string) => (view.display = readStudyDisplay(value))}
			/>
			<Select
				label="Color scheme"
				items={schemeOptions}
				{portalTo}
				bind:value={() => view.scheme, (value: string) => (view.scheme = readStudyScheme(value))}
			/>
		</SidebarSection>
		{@render sandboxSections(portalTo)}
	{/snippet}
	{#snippet stage(portalTo: HTMLElement | undefined, quickBar: Snippet | undefined)}
		<div class="module-graph-split" data-graph-open={graphOpen || undefined}>
			<StageViewer
				drawables={painted}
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
