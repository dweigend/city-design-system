<script lang="ts">
	import { bounds } from '$lib/core/geometry';
	import { page } from '$app/state';
	import { IconButton } from '$lib/ui/icon-button';
	import StageViewer from '../StageViewer.svelte';
	import { ParameterTable } from '$lib/ui/inspector';
	import ChapterExplainers from '../_explainers/ChapterExplainers.svelte';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import { useChapterDemo } from '../_inspector/chapter-demo.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { toStage } from '../_inspector/session';
	import { chapterAt } from '../chapters';
	import { readParameters } from '../_inspector/groups';
	import { readInspectorGroups } from '../_inspector/gui-adapter';
	import { createLandscapeDemo, fit, viewParameter } from './demo';
	import { explainers } from './explainers';
	import type { PageData } from './$types';
	let { data }: { data: PageData } = $props();
	const chapter = chapterAt('/landscape');
	const readDemo = useChapterDemo(
		createLandscapeDemo,
		(): Parameters<typeof createLandscapeDemo> => [page.url.searchParams, data.presets]
	);
	const demo = $derived(readDemo());
	const session = $derived(demo.session);
	const seed = $derived(session.snapshot.input.seed);
	const groups = $derived(readInspectorGroups(demo.gui, { showFormattedValues: false }));
	const parameters = $derived([...readParameters(data.presets[0].inputs), viewParameter]);
	const { frame } = $derived(session.snapshot);
	const stageMetadata = $derived(frame.stage);
	const stageFit = $derived(
		stageMetadata?.points?.length
			? { ...fit, ...stageMetadata.fit, focus: bounds(stageMetadata.points) }
			: (stageMetadata?.fit ?? fit)
	);
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />

<DemoShell {session} {groups} timing={frame.timing} modulePreset heroLabel="River valley">
	{#snippet primary()}
		{#if typeof seed === 'number'}
			<div class="cluster sidebar-row">
				<IconButton icon="dices" label="New terrain" onclick={demo.rerollSeed} />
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
