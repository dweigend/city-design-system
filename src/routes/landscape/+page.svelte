<script lang="ts">
	import { bounds } from '$lib/core/geometry';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { IconButton } from '$lib/ui/icon-button';
	import StageViewer from '../StageViewer.svelte';
	import { ParameterTable } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import ChapterHeader from '../ChapterHeader.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { toStage } from '../_inspector/session';
	import { chapterAt } from '../chapters';
	import { readParameters } from '../_inspector/groups';
	import type { DemoTiming } from '../_inspector/demo-wire';
	import { createLandscapeDemo, fit, terrainGroups } from './demo';
	import { nextSeed, viewParameter } from './descriptor';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const chapter = chapterAt('/landscape');
	const demo = $derived(createLandscapeDemo(page.url.searchParams, data.presets));
	const session = $derived(demo.session);
	const seed = $derived(Number(session.snapshot.input.seed));
	const groups = $derived(terrainGroups(session));
	const parameters = $derived([...readParameters(data.presets[0].inputs), viewParameter]);
	const timing = $derived((session.snapshot.frame as { timing?: DemoTiming }).timing);
	const stageMetadata = $derived(session.snapshot.frame.stage);
	const stageFit = $derived(
		stageMetadata?.points?.length
			? { ...fit, ...stageMetadata.fit, focus: bounds(stageMetadata.points) }
			: (stageMetadata?.fit ?? fit)
	);

	$effect(() => {
		const current = demo;
		untrack(() => current.session.start());
		return () => current.close();
	});
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />

<DemoShell
	{session}
	{groups}
	{timing}
	modulePreset
	heroLabel="River valley"
	openSections={['seed']}
>
	{#snippet sections()}
		{#if typeof session.snapshot.input.seed === 'number'}
			<SidebarSection value="seed" label="Seed">
				<div class="cluster sidebar-row">
					<IconButton
						icon="dices"
						label="New terrain"
						onclick={() => session.setInput({ ...session.snapshot.input, seed: nextSeed(seed) })}
					/>
					<span class="data">Seed {seed}</span>
				</div>
			</SidebarSection>
		{/if}
	{/snippet}
	{#snippet stage()}
		<StageViewer
			{...toStage(session.snapshot)}
			display={stageMetadata?.display ?? 'normal'}
			label={stageMetadata?.label ?? 'River valley'}
			landscape={stageMetadata?.landscape ?? true}
			fit={stageFit}
		/>
	{/snippet}
</DemoShell>

<div class="stack chapter-notes">
	<p class="lead">
		<code translate="no">domain/valley</code> generates a deterministic catchment and exposes
		terrain and water queries for the city. <code translate="no">scene/valley-projection</code>
		turns that model into a regional strip with ground, water and cut sides for the shared stage.
	</p>

	<h2>Generation and projection</h2>
	<ol class="stack">
		<li>
			<p>
				<strong>Catchment and drainage.</strong> The seed, sinuosity and relief shape the base terrain.
				A drainage solve finds downstream receivers and spill elevations.
			</p>
		</li>
		<li>
			<p>
				<strong>Reaches and lakes.</strong> The receiver graph supplies the trunk, tributaries, junctions
				and lake outlets. Runoff sets channel discharge and wet widths. The prepared catchment can be
				reused across runoff values.
			</p>
		</li>
		<li>
			<p>
				<strong>Terrain field and water union.</strong> The projector samples terrain heights and ground
				bands, assigns a contour interval, and clips and joins water surfaces within the displayed strip.
			</p>
		</li>
		<li>
			<p>
				<strong>Stage projection.</strong> Ground, water and cut sides become indexed meshes. The stage
				draws them with contour bands and tributary strokes. Relief and lake area report true metric values
				even where the scene exaggerates height.
			</p>
		</li>
	</ol>

	<h2>Included subsystems</h2>
	<p>
		The valley model exposes the river course, reaches, lakes, a height grid and point queries for
		elevation, slope and water cover. The projection supplies the display geometry and measurements
		for relief, water coverage and lake area. River metrics measure channel length and sinuosity.
	</p>

	<h2>API parameter reference</h2>
	<p>
		<code translate="no">Valley.create</code> accepts a seed and an optional set of terrain ratios.
		The demo URL accepts those same values and a <code translate="no">view</code> for the camera.
	</p>
	<ParameterTable label="Landscape API parameters" {parameters} />
</div>
