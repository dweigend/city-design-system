<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { StageView } from '../lib/scene/stage-view';
	import { IconButton } from '../lib/ui/icon-button';

	const props: Omit<ComponentProps<typeof StageView>, 'cameraControls'> = $props();
</script>

<StageView {...props}>
	{#snippet cameraControls(reset)}
		<IconButton icon="locate-fixed" label="Reset view" onclick={reset} />
	{/snippet}
</StageView>
