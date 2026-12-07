<script lang="ts">
	// Lab B (#186): fast evolution of test houses th-03, th-24 and th-23 on the bare stage.
	import { page } from '$app/state';
	import StageViewer from '../../../StageViewer.svelte';
	import { labVariants } from './variants';

	const id = $derived(page.url.searchParams.get('id') ?? 'th-03');
	const house = $derived((labVariants[id] ?? labVariants['th-03'])());
</script>

<svelte:head><title>Lab B · {id}</title></svelte:head>

<div class="test-house-lab-stage lab-b">
	{#key id}
		<StageViewer
			drawables={house.drawables}
			view="iso"
			display="normal"
			fit={house.fit}
			flushOnShow
			label={`Lab B ${id}: ${house.title}`}
		/>
	{/key}
</div>
