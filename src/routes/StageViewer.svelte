<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { StageView } from '../lib/scene/stage-view';
	import { IconButton } from '../lib/ui/icon-button';
	import { readCameraReset } from './_inspector/camera-reset.svelte';

	const props: Omit<
		ComponentProps<typeof StageView>,
		'cameraControls' | 'onCameraReset'
	> = $props();
	// Inside a demo shell the reset lives in its sidebar, never on the canvas.
	const host = readCameraReset();
	let published: (() => void) | undefined;

	function publish(reset: (() => void) | undefined) {
		if (!host) return;
		if (reset) host.reset = published = reset;
		else if (host.reset === published) host.reset = published = undefined;
	}
</script>

{#if host}
	<StageView {...props} onCameraReset={publish} />
{:else}
	<StageView {...props}>
		{#snippet cameraControls(reset)}
			<IconButton icon="locate-fixed" label="Reset view" onclick={reset} />
		{/snippet}
	</StageView>
{/if}
