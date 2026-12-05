<script lang="ts">
	// Lab F (#186): fast evolution of grid-module, carved-void and material-contrast test houses th-22, th-19 and th-18 on the bare stage.
	import { page } from '$app/state';
	import StageViewer from '../../../StageViewer.svelte';
	import { labStyle } from './kit';
	import { labVariants } from './variants';

	const id = $derived(page.url.searchParams.get('id') ?? 'th-22');
	const house = $derived((labVariants[id] ?? labVariants['th-22'])());
</script>

<svelte:head><title>Lab F · {id}</title></svelte:head>

<div class="lab-f" style={labStyle}>
	{#key id}
		<StageViewer
			drawables={house.drawables}
			view="iso"
			display="normal"
			fit={house.fit}
			flushOnShow
			label={`Lab F ${id}: ${house.title}`}
		/>
	{/key}
</div>

<style>
	.lab-f {
		width: 100vw;
		height: 100vh;
		display: grid;
	}
</style>
