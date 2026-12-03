<script lang="ts">
	import { resolve } from '$app/paths';
	import type { View } from '../../../lib/scene/stage';
	import { Select } from '../../../lib/ui/select';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { chapterAt } from '../../chapters';
	import { createReusePicture, reuseOptions, reuseSteps, type ReuseStep } from './reuse';

	const chapter = chapterAt('/supply');
	const title = 'Component reuse';
	const readFrame = createReusePicture();
	let step = $state<ReuseStep>(reuseSteps[0]);
	let view = $state<View>('iso');
	const frame = $derived(readFrame(step));
	const label = $derived(
		`Precast façade bay · ${frame.component.id} · ${frame.component.massKg.toLocaleString('en')} kg · ${frame.condition} · ${frame.label}`
	);
</script>

<svelte:head>
	<title>{title} · City Design System</title>
</svelte:head>

<ChapterHeader
	number={chapter.number}
	{title}
	lead="Materials circulate too. One precast bay leaves a house, is inspected, travels by rail and is seated in another."
/>

<DemoShell heroLabel="Component reuse chain" bind:view>
	{#snippet primary(portalTo)}
		<Select
			label="Reuse step"
			items={reuseOptions}
			{portalTo}
			bind:value={
				() => step, (value: string) => (step = reuseSteps.find((id) => id === value) ?? step)
			}
		/>
	{/snippet}
	{#snippet stage()}
		<StageViewer drawables={frame.drawables} {view} display="normal" {label} fit={frame.fit} />
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p>
		The yard follows the same bay through deconstruction, inspection, rail transport and
		reinstallation. The rejected step shows a second bay with a fractured joint, which goes to raw
		material recovery instead.
	</p>
	<p><a href={resolve('/supply')}>Back to water and power in the city</a></p>
</div>
