<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { ParameterTable } from '$lib/ui/inspector';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import StageViewer from '../StageViewer.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import type { DemoTiming } from '../_inspector/demo-wire';
	import { toStage } from '../_inspector/session';
	import { readStage } from '../_inspector/stage';
	import { chapterAt } from '../chapters';
	import ArchitectureEditorial from './ArchitectureEditorial.svelte';
	import { createArchitectureDemo } from './demo';
	import { architectureGroups, parameters, readSheet, sheetItems } from './descriptor';
	import SandboxSupplement from './SandboxSupplement.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const chapter = chapterAt('/architecture');
	const demo = $derived(createArchitectureDemo(page.url.searchParams, data.presets));
	const session = $derived(demo.session);
	const groups = $derived(architectureGroups(session, setSheet));
	const snapshot = $derived(session.snapshot);
	const frame = $derived(snapshot.frame);
	const view = $derived(snapshot.view);
	const stageProps = $derived(
		readStage(frame, view, () => ({ label: 'House and court on a parcel', display: 'normal' }))
	);
	const sheet = $derived(readSheet(snapshot.preset.id, frame.input.sheet));
	const heroLabel = $derived(
		['massing', 'frame', 'envelope', 'tubes', 'docking'].includes(sheet)
			? (sheetItems.find(({ value }) => value === sheet)?.label ?? 'Architecture')
			: 'House and court on a parcel'
	);

	$effect(() => {
		const current = demo;
		untrack(() => current.session.start());
		return () => current.close();
	});

	function setSheet(value: string) {
		demo.setSheet(value);
		const location = page.shallow?.url ?? page.url;
		const query = new SvelteURLSearchParams(location.search);
		query.set('sheet', value === 'one' ? 'house' : value);
		void goto(resolve(`/architecture?${query}${location.hash}`), {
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

<ChapterHeader number={chapter.number} title={chapter.title} />

<DemoShell
	{session}
	{groups}
	{heroLabel}
	modulePreset
	timing={'timing' in frame ? (frame.timing as DemoTiming) : undefined}
>
	{#snippet stage()}
		<!-- Landscape rendering is selected when the stage opens. -->
		{#key Boolean(stageProps.landscape)}
			<StageViewer {...toStage(session.snapshot)} {...stageProps} />
		{/key}
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p class="lead">
		<code translate="no">domain/cell-space</code> divides the parcel into quads and stacks them into
		storeys. <code translate="no">domain/house-court</code> occupies cells from the frontage inward, leaving
		room for a court and a passage to it (FORM-1). The style sets parameters over the same cell space.
	</p>
	<p>
		<code translate="no">scene/house-projection</code> assigns materials, limits cladding triangles and
		projects the occupied cells. The massing sheet applies setback and porosity, then projects an assembled,
		exploded or sectioned model. The comparison sheets hold the other inputs constant while changing their
		named dimensions.
	</p>
	<p>
		The construction sheets cover attachments, load paths, tubes and fabric at fixed grips. Explore
		the <a href={resolve('/architecture/dock-study')}>face docking study</a> and the
		<a href={resolve('/architecture/structure')}>structure study</a> for their carrier and frame
		controls. The
		<a href={resolve('/architecture/modules?sink=study&seed=7')}>sink insertion study</a>
		exposes insertion depth and joint width (FORM-15).
	</p>
	<h2>API parameter reference</h2>
	<ParameterTable label="Architecture API parameters" {parameters} />
</div>

<PrincipleNotes title="Planned foundations" ids={['FORM-8', 'FORM-14']} />
<PrincipleNotes
	title="Planned body model"
	ids={['GRID-7', 'GRID-10', 'FORM-5', 'FORM-15', 'FORM-16']}
/>

<SandboxSupplement />
<ArchitectureEditorial />
