<script lang="ts">
	import { resolve } from '$app/paths';
	import type { View } from '../../../lib/scene/stage';
	import { Select } from '../../../lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { chapterAt } from '../../chapters';
	import {
		createSchematic,
		readSchematicElements,
		readSchematicRoute,
		readSchematicSelection,
		routePairs,
		schematicFit,
		walkwayLevels
	} from '../schematic';

	const chapter = chapterAt('/paths');
	const title = 'Walking network schematic';
	const format = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
	let walkway = $state<string>(walkwayLevels[0].value);
	let selectedPair = $state<string>(routePairs[0].value);
	let inspected = $state<string>('none');
	let view = $state<View>('iso');

	const level = $derived(walkwayLevels.find(({ value }) => value === walkway) ?? walkwayLevels[0]);
	const pair = $derived(routePairs.find(({ value }) => value === selectedPair) ?? routePairs[0]);
	const schematic = $derived(createSchematic(level.level));
	const elementItems = $derived(readSchematicElements(schematic));
	const selection = $derived(readSchematicSelection(schematic, inspected));
	$effect(() => {
		if (inspected !== 'none' && !selection) inspected = 'none';
	});
	const highlighted = $derived(readSchematicRoute(schematic, pair));
	const drawables = $derived([
		...schematic.drawables,
		...highlighted.drawables,
		...(selection ? [selection.drawable] : [])
	]);
</script>

<svelte:head>
	<title>{title} · City Design System</title>
</svelte:head>

<ChapterHeader
	number={chapter.number}
	{title}
	lead="Dots mark junctions, and the heavier line follows the shortest route. At ground level the path goes around the walled yard. Elevated walkways cut across it, saving distance at the cost of a climb."
/>

<DemoShell heroLabel="Walking network schematic" bind:view openSections={['route', 'inspect']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			fit={schematicFit}
			label="Two river banks with a footbridge, a walled yard, an elevated transit line and the highlighted walking route"
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="route" label="Walking route">
			<Select label="Walkway level" items={walkwayLevels} {portalTo} bind:value={walkway} />
			<Select label="Route" items={routePairs} {portalTo} bind:value={selectedPair} />
		</SidebarSection>
		<SidebarSection value="inspect" label="Network elements">
			<Select
				label="Inspect"
				items={elementItems}
				{portalTo}
				bind:value={() => (selection ? inspected : 'none'), (value: string) => (inspected = value)}
			/>
			{#if selection}
				<p class="small data" role="status">
					{#if selection.kind === 'node'}
						Node {selection.id} · {selection.levelLabel} · Edges: {selection.connections.join(', ')}
					{:else}
						Edge {selection.id} ({selection.edgeKind}) · {selection.from} ↔ {selection.to} · {format.format(
							selection.lengthM
						)}&nbsp;m
					{/if}
				</p>
			{/if}
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p>
		<a href={resolve('/paths')}>The chapter's city</a> lays the same kind of network between its houses.
	</p>
</div>
