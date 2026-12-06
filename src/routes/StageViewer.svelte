<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { StageInstance } from '$lib/scene/stage';
	import { StageView } from '../lib/scene/stage-view';
	import { readPartPreview } from './_inspector/part-preview';
	import { readCameraReset } from './_inspector/camera-reset.svelte';

	const props: Omit<ComponentProps<typeof StageView>, 'onCameraReset'> = $props();
	const host = readCameraReset();
	const preview = readPartPreview();
	let published: (() => void) | undefined;

	function publishTransform(set: StageInstance['setPartTransform'] | undefined) {
		if (preview) preview.set = set;
	}

	function publish(reset: (() => void) | undefined) {
		if (!host) return;
		if (reset) host.reset = published = reset;
		else if (host.reset === published) host.reset = published = undefined;
	}
</script>

<StageView
	{...props}
	onCameraReset={host ? publish : undefined}
	onPartTransform={preview ? publishTransform : props.onPartTransform}
	onAfterShow={preview ? () => preview.onAfterShow?.() : props.onAfterShow}
/>
