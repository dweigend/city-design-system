<script lang="ts">
	import { bounds } from '$lib/core/geometry';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { IconButton } from '$lib/ui/icon-button';
	import StageViewer from '../StageViewer.svelte';
	import { ParameterTable } from '$lib/ui/inspector';
	import ChapterExplainers from '../_explainers/ChapterExplainers.svelte';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { toStage } from '../_inspector/session';
	import { chapterAt } from '../chapters';
	import { readParameters } from '../_inspector/groups';
	import { readInspectorGroups } from '../_inspector/gui-adapter';
	import type { DemoTiming } from '../_inspector/demo-wire';
	import { createLandscapeDemo, fit, viewParameter } from './demo';
	import { explainers } from './explainers';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const chapter = chapterAt('/landscape');
	const demo = $derived.by(() => {
		const search = page.url.searchParams;
		const { presets } = data;
		return untrack(() => createLandscapeDemo(search, presets));
	});
	const session = $derived(demo.session);
	const seed = $derived(Number(session.snapshot.input.seed));
	const groups = $derived(readInspectorGroups(demo.gui, { showFormattedValues: false }));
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

	function drawSeed() {
		demo.rerollSeed();
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />

<DemoShell {session} {groups} {timing} modulePreset heroLabel="River valley">
	{#snippet primary()}
		{#if typeof session.snapshot.input.seed === 'number'}
			<div class="cluster sidebar-row">
				<IconButton icon="dices" label="New terrain" onclick={drawSeed} />
				<span class="data">Seed {seed}</span>
			</div>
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

<ChapterExplainers {...explainers} />

<div class="stack chapter-notes">
	<h2>API parameter reference</h2>
	<p>
		<code translate="no">Valley.create</code> accepts a seed and an optional set of terrain ratios.
		The demo URL accepts those same values and a <code translate="no">view</code> for the camera.
	</p>
	<ParameterTable label="Landscape API parameters" {parameters} />
</div>

<PrincipleNotes title="Planned ground model and vegetation" ids={['GRID-9', 'GROW-9']} />
