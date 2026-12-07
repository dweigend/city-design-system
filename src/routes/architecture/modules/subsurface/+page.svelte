<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { terrainModes } from '$lib/domain/subsurface';
	import { projectSubsurfaceStudy, subsurfaceStudyFit } from '$lib/scene/architecture-projection';
	import type { View } from '$lib/scene/stage';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { readIntegratedSubsurfaceStudy } from '$lib/world/architecture-studies';
	import ChapterHeader from '../../../ChapterHeader.svelte';
	import StageViewer from '../../../StageViewer.svelte';
	import DemoShell from '../../../_inspector/DemoShell.svelte';

	const labels = { flat: 'Flat', slope: 'Slope', terrace: 'Terrace' };
	const choices = terrainModes.map((value) => ({ value, label: labels[value] }));
	const location = $derived(page.shallow?.url ?? page.url);
	const mode = $derived(
		terrainModes.find((value) => value === location.searchParams.get('terrain')) ?? 'terrace'
	);
	const study = $derived(readIntegratedSubsurfaceStudy(35, mode));
	const drawables = $derived(study.model ? projectSubsurfaceStudy(study.model) : []);
	const length = new Intl.NumberFormat('en', {
		style: 'unit',
		unit: 'meter',
		maximumFractionDigits: 2
	});
	let view = $state<View>('iso');

	function selectTerrain(value: string) {
		const params = new SvelteURLSearchParams(location.search);
		params.set('terrain', value);
		void goto(resolve(`/architecture/modules/subsurface?${params}`), {
			state: page.state,
			shallow: true,
			replace: true,
			reset: false
		});
	}
</script>

<svelte:head>
	<title>Subsurface and growth · City Design System</title>
</svelte:head>

<ChapterHeader title="Subsurface and growth" />

<DemoShell heroLabel="Subsurface and growth study" bind:view openSections={['terrain']}>
	{#snippet stage()}
		{#if study.model}
			<StageViewer
				{drawables}
				{view}
				display="normal"
				fit={subsurfaceStudyFit}
				label={`${labels[mode]} cutaway with six strata, foundations, a basement, utilities and roots`}
			/>
		{:else if !study.result.ok}
			<p role="status">{study.result.message}</p>
		{/if}
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="terrain" label="Terrain">
			<Select
				label="Terrain profile"
				items={choices}
				bind:value={() => mode, selectTerrain}
				{portalTo}
			/>
			{#if study.model}
				<p class="small">Groundwater {length.format(study.model.site.column.groundwaterZ)}</p>
			{/if}
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes">
	<a class="small" href={resolve('/architecture/modules')}>Module sandbox</a>
</div>
