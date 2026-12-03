<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { StageView } from '../lib/scene/stage-view';
	import { readCameraReset } from './_inspector/camera-reset.svelte';

	const props: Omit<ComponentProps<typeof StageView>, 'onCameraReset'> = $props();
	const host = readCameraReset();
	let published: (() => void) | undefined;

	function publish(reset: (() => void) | undefined) {
		if (!host) return;
		if (reset) host.reset = published = reset;
		else if (host.reset === published) host.reset = published = undefined;
	}
</script>

<StageView {...props} onCameraReset={host ? publish : undefined} />
