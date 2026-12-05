<script lang="ts">
	import type { View } from '$lib/scene/stage';
	import type { ViewFit } from '$lib/scene/stage';
	import DemoShell from '../../../_inspector/DemoShell.svelte';
	import StageViewer from '../../../StageViewer.svelte';
	import type { LabScene } from './kit';

	let { scene }: { scene: LabScene } = $props();
	let view = $state<View>('iso');
	const fit = $derived<ViewFit>({
		bearing: scene.camera.bearing,
		elevation: scene.camera.elevation,
		fill: scene.camera.fill,
		zoom: scene.camera.zoom,
		...(scene.focus && { focus: scene.focus })
	});
</script>

<DemoShell heroLabel={`Lab ${scene.id} · ${scene.title}`} bind:view>
	{#snippet stage()}
		<StageViewer
			drawables={scene.drawables}
			{view}
			display="normal"
			{fit}
			flushOnShow
			label={`Test-house lab ${scene.id}: ${scene.title}`}
		/>
	{/snippet}
</DemoShell>
