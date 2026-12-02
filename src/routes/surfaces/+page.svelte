<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { resolveInput } from '$lib/core/params';
	import { ParameterTable } from '$lib/ui/inspector';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import ChapterHeader from '../ChapterHeader.svelte';
	import StageViewer from '../StageViewer.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { readStage } from '../_inspector/stage';
	import { chapterAt } from '../chapters';
	import { viewItems } from '../view-icons';
	import { createSurfaceDemo } from './demo';
	import { parameters, surfaceGroups, surfaceSchema } from './descriptor';
	import { readSurfaceStage } from './production';

	const chapter = chapterAt('/surfaces');
	const demo = $derived(createSurfaceDemo(page.url.searchParams));
	const session = $derived(demo.session);
	const groups = $derived(surfaceGroups(session, setSpecimen));
	const { frame, view } = $derived(session.snapshot);
	const stageProps = $derived(
		readStage(frame, view, () =>
			readSurfaceStage(resolveInput(surfaceSchema, frame.input), demo.query)
		)
	);

	$effect(() => {
		const current = session;
		return () => current.close();
	});

	function setSpecimen(value: string) {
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

<DemoShell {session} {groups} heroLabel="Material specimens">
	{#snippet hud()}
		<ToggleGroup
			label="View"
			items={viewItems}
			bind:value={
				() => session.snapshot.view, (value) => session.setView(value === 'plan' ? 'plan' : 'iso')
			}
		/>
	{/snippet}
	{#snippet stage(stageState)}
		<StageViewer {...stageState} {...stageProps} />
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
