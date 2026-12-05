<script lang="ts">
	import type { View } from '$lib/scene/stage';
	import { defaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { projectStudy, readStudyGeometry } from './projection';
	import { readStudyFit, readStudyFocus } from './study-camera';
	import { readFrameStudy, type FrameStudyRule } from './frame-study';

	let { seed, rule }: { seed: number; rule: FrameStudyRule } = $props();
	let view = $state<View>('iso');
	const study = $derived(readFrameStudy(seed, { rule }));
	const fit = $derived(
		readStudyFit(readStudyFocus(study.site, study.occupancy, study.bearing.foundations))
	);
	const drawables = $derived.by(() => {
		const { site, occupancy, bearing, gravity, bodies, connections } = study;
		const geometry = readStudyGeometry(site, occupancy, bodies, bearing.foundations);
		return projectStudy(
			site,
			{ occupancy, placed: [], counter: 1 },
			{ system: 'stack', suggestions: true, guide: false, connecting: true },
			{ ...bearing, connections, gravity },
			{ ...geometry, growth: [] }
		);
	});
</script>

<DemoShell heroLabel={`Local frames · ${seed}`} bind:view>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			{fit}
			display="normal"
			flushOnShow
			dragSlopPx={defaults.clickSlopPx}
			label={`Local frame ensemble, seed ${seed}, ${rule}`}
		/>
	{/snippet}
</DemoShell>
