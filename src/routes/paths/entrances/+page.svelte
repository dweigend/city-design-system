<script lang="ts">
	import type { View } from '$lib/scene/stage';
	import { ToggleGroup } from '../../../lib/ui/toggle-group';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { createEntranceFixture, eastDoors, type EastDoor } from './fixture';
	import { crossingDirection, entranceContext, entranceFit } from './view';

	let entrance = $state<EastDoor>('east-south');
	const scene = $derived(createEntranceFixture(entrance));
	const drawables = $derived([
		...entranceContext,
		...scene.drawables,
		// The recessed doors already mark both ends of the route.
		...scene.trace.drawables.map((part) => ({ ...part, fillVisible: false })),
		...crossingDirection(scene.route)
	]);
	let view = $state<View>('iso');
</script>

<svelte:head>
	<title>House entrance routes · City Design System</title>
</svelte:head>

<ChapterHeader
	title="House entrance routes"
	lead="Follow the stair around the west house and cross above the ground lane to the east house."
/>

<DemoShell heroLabel="House entrance route fixture" bind:view openSections={['entrance']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			fit={entranceFit}
			label="An outdoor stair wraps around the west house and meets a walkway above the ground lane"
		/>
	{/snippet}
	{#snippet sections()}
		<SidebarSection value="entrance" label="Entrance">
			<ToggleGroup
				label="Connect to"
				showLabel
				items={eastDoors}
				bind:value={
					() => entrance,
					(value) => (entrance = value === 'east-north' ? 'east-north' : 'east-south')
				}
			/>
		</SidebarSection>
	{/snippet}
</DemoShell>
