<script lang="ts">
	import { page } from '$app/state';
	import { resolveInput } from '$lib/core/params';
	import { ParameterTable } from '$lib/ui/inspector';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import ChapterHeader from '../ChapterHeader.svelte';
	import StageViewer from '../StageViewer.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { readStage } from '../_inspector/stage';
	import { chapterAt } from '../chapters';
	import { houseUses } from '../house-uses';
	import { viewItems } from '../view-icons';
	import { createSupplyDemo } from './demo';
	import { parameters, supplyGroups, supplySchema } from './descriptor';
	import { readSupplyStage } from './production';

	const chapter = chapterAt('/supply');
	const uses = houseUses.filter(({ use }) => use !== 'public' && use !== 'office');
	const session = $derived(createSupplyDemo(page.url.searchParams));
	const groups = $derived(supplyGroups(session));
	const frame = $derived(session.snapshot.frame);
	const input = $derived(resolveInput(supplySchema, frame.input));
	const heroLabel = $derived(
		input.picture === 'reuse' ? 'Component reuse chain' : 'Sponge city comparison'
	);
	const stageProps = $derived(
		readStage(frame, session.snapshot.view, () => readSupplyStage(input))
	);

	$effect(() => {
		const current = session;
		return () => current.close();
	});
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} />

<div class="supply-demo">
	<DemoShell {session} {groups} {heroLabel}>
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
		{#if input.picture === 'sponge'}
			<details class="supply-legend">
				<summary class="label">Legend</summary>
				<ul class="cluster house-uses small" role="list" aria-label="Utility and building colors">
					<li><span data-tone="water"></span> Water</li>
					<li><span data-tone="energy"></span> Power</li>
					{#if !input.transparency}
						{#each uses as { use, label, tone } (use)}
							<li><span data-tone={tone}></span> {label}</li>
						{/each}
					{/if}
				</ul>
			</details>
		{/if}
		<p class="lead">
			<code translate="no">domain/house-court</code> builds the two mixed-use houses.
			<code translate="no">scene/house-projection</code> assigns each storey its use colour. The district
			connects both houses to a cistern and a power cabinet.
		</p>
		<p>
			The dry and wet illustrations pair with either a concrete swale or a planted basin and green
			roofs. Each combination selects a fixed cistern level and storage label.
		</p>
		<p>
			The reuse yard shows the same precast bay through deconstruction, inspection, rail transport
			and reinstallation. The rejected step shows a separate bay with a fractured joint. Each
			illustration builds on first use and retains its fixed frames for subsequent visits.
		</p>
		<h2>API parameter reference</h2>
		<ParameterTable label="Supply API parameters" {parameters} />
	</div>
</div>
