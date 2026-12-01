<script lang="ts">
	import { ToggleGroup } from '../../../lib/ui/toggle-group';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import ChapterViewer from '../../ChapterViewer.svelte';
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
	const format = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
</script>

<svelte:head>
	<title>House entrance routes · City Design System</title>
</svelte:head>

<ChapterHeader
	title="House entrance routes"
	lead="Follow the stair around the west house and cross above the ground lane to the east house."
/>

<section class="chapter-hero paths-hero" aria-label="House entrance route fixture">
	<ChapterViewer
		stage={{
			drawables,
			view: 'iso',
			display: 'normal',
			fit: entranceFit,
			label:
				'An outdoor stair wraps around the west house and meets a walkway above the ground lane'
		}}
	>
		{#snippet controls()}
			<div class="control-choice">
				<ToggleGroup
					label="Connect to"
					showLabel
					items={eastDoors}
					bind:value={
						() => entrance,
						(value) => (entrance = value === 'east-north' ? 'east-north' : 'east-south')
					}
				/>
			</div>
		{/snippet}
	</ChapterViewer>

	<dl
		class="paths-metrics chapter-aspect-values data"
		aria-label="Route metrics"
		aria-live="polite"
	>
		{#if scene.route}
			<div>
				<dt>Route length</dt>
				<dd>{format.format(scene.route.lengthM)}&nbsp;m</dd>
			</div>
			<div>
				<dt>Climb</dt>
				<dd>{format.format(scene.route.climbM)}&nbsp;m</dd>
			</div>
		{/if}
	</dl>
</section>
