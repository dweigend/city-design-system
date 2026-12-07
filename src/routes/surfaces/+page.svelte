<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import type { PageProps } from './$types';
	import { surfaceSchema } from '$lib/scene/surface-specimens';
	import { ParameterTable } from '$lib/ui/inspector';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { useChapterDemo } from '../_inspector/chapter-demo.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { readParameters } from '../_inspector/groups';
	import { readInspectorGroups } from '../_inspector/gui-adapter';
	import { toStage } from '../_inspector/session';
	import { readStage } from '../_inspector/stage';
	import { chapterAt } from '../chapters';
	import { createSurfaceDemo, specimenField } from './demo';
	let { data }: PageProps = $props();
	const chapter = chapterAt('/surfaces');
	const parameters = [{ ...specimenField, id: 'specimen' }, ...readParameters(surfaceSchema)];
	const readDemo = useChapterDemo(createSurfaceDemo, (): Parameters<typeof createSurfaceDemo> => [
		page.url.searchParams,
		data.presets,
		setSpecimenUrl
	]);
	const demo = $derived(readDemo());
	const session = $derived(demo.session);
	const groups = $derived(readInspectorGroups(demo.gui));
	const { frame, view } = $derived(session.snapshot);
	const stageProps = $derived(
		readStage(frame, view, () => ({ label: 'Material specimens', display: 'normal' }))
	);
	function setSpecimenUrl(value: string) {
		const location = page.shallow?.url ?? page.url;
		const query = new SvelteURLSearchParams(location.search);
		query.set('specimen', value);
		void goto(resolve(`/surfaces?${query}${location.hash}`), {
			shallow: true,
			replace: true,
			reset: false,
			state: page.state
		});
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />

<DemoShell {session} {groups} heroLabel="Material specimens" modulePreset timing={frame.timing}>
	{#snippet stage()}
		<StageViewer {...toStage(session.snapshot)} {...stageProps} />
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p class="lead">
		<code translate="no">domain/material</code> generates cladding on planar patches. Each patch defines
		its local axes, dimensions, openings and triangle budget. Both library volumes share one wall pattern
		frame so stripes and perforations line up across the body (MAT-9).
	</p>
	<p>
		Near draws marks, grain and joints. Mid retains openings. Far retains the silhouette and large
		patterns. Plain uses solid tones, and Pencil draws edges and joints. <code translate="no"
			>scene/surface</code
		>
		assigns colours and finishes to the generated slots (MAT-1).
	</p>
	<h2>API parameter reference</h2>
	<ParameterTable label="Surfaces API parameters" {parameters} />
</div>

<PrincipleNotes title="Planned cut-face materials" ids={['MAT-16']} />
