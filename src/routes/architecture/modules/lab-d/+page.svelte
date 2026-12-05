<script lang="ts">
	// Lab D (#186): fast evolution of exoskeleton test houses th-06, th-09 and th-16 on the bare stage.
	import { page } from '$app/state';
	import StageViewer from '../../../StageViewer.svelte';
	import { labStyle } from './kit';
	import { labVariants } from './variants';

	const id = $derived(page.url.searchParams.get('id') ?? 'th-06');
	const house = $derived((labVariants[id] ?? labVariants['th-06'])());
</script>

<svelte:head><title>Lab D · {id}</title></svelte:head>

<div class="lab-d" style={labStyle}>
	{#key id}
		<StageViewer
			drawables={house.drawables}
			view="iso"
			display="normal"
			fit={house.fit}
			flushOnShow
			label={`Lab D ${id}: ${house.title}`}
		/>
	{/key}
</div>

<style>
	.lab-d {
		width: 100vw;
		height: 100vh;
		display: grid;
	}
</style>
