<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { ParameterTable } from '$lib/ui/inspector';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import ChapterHeader from '../ChapterHeader.svelte';
	import StageViewer from '../StageViewer.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { readStage } from '../_inspector/stage';
	import { chapterAt } from '../chapters';
	import { viewItems } from '../view-icons';
	import { createArchitectureDemo } from './demo';
	import { architectureGroups, parameters } from './descriptor';
	import { houseLabel } from './production';
	import { readStudy } from './studies';

	const chapter = chapterAt('/architecture');
	const demo = $derived(createArchitectureDemo(page.url.searchParams));
	const session = $derived(demo.session);
	const groups = $derived(architectureGroups(session, setSheet));
	const snapshot = $derived(session.snapshot);
	const frame = $derived(snapshot.frame);
	const view = $derived(snapshot.view);
	const stageProps = $derived(
		readStage(frame, view, () => ({ label: houseLabel, display: 'normal' }))
	);
	const sheet = $derived(String(frame.input.sheet));
	const heroLabel = $derived(
		sheet === 'massing'
			? 'Massing operators'
			: (readStudy(sheet)?.label ?? 'House and court on a parcel')
	);

	$effect(() => {
		const current = demo;
		untrack(() => current.start());
		return () => current.session.close();
	});

	function setSheet(value: string) {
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

<DemoShell {session} {groups} {heroLabel}>
	{#snippet hud()}
		<ToggleGroup
			label="View"
			items={viewItems}
			bind:value={() => view, (value) => session.setView(value === 'plan' ? 'plan' : 'iso')}
		/>
	{/snippet}
	{#snippet stage(stageState)}
		<!-- Landscape rendering is selected when the stage opens. -->
		{#key Boolean(stageProps.landscape)}
			<StageViewer {...stageState} {...stageProps} />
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
		<a href={resolve('/architecture/structure')}>structure study</a> for their carrier and frame controls.
	</p>
	<h2>API parameter reference</h2>
	<ParameterTable label="Architecture API parameters" {parameters} />
</div>
