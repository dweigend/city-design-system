<script lang="ts">
	// Lab I (#186): fast evolution of outer-shell and gradient test houses th-12, th-04 and th-27 on the bare stage.
	import { page } from '$app/state';
	import StageViewer from '../../../StageViewer.svelte';
	import { labVariants } from './variants';

	const id = $derived(page.url.searchParams.get('id') ?? 'th-12');
	const house = $derived((labVariants[id] ?? labVariants['th-12'])());
</script>

<svelte:head><title>Lab I · {id}</title></svelte:head>

<div class="test-house-lab-stage lab-i">
	{#key id}
		<StageViewer
			drawables={house.drawables}
			view="iso"
			display="normal"
			fit={house.fit}
			flushOnShow
			label={`Lab I ${id}: ${house.title}`}
		/>
	{/key}
</div>
