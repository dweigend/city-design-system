<script lang="ts">
	import { Slider } from '$lib/ui/slider';
	import type { InspectorControl } from '$lib/ui/inspector';

	let {
		control,
		onPreview,
		onPreviewEnd,
		settled,
		pending
	}: {
		control: Extract<InspectorControl, { kind: 'number' }>;
		onPreview: (value: number) => void;
		onPreviewEnd: () => void;
		settled: number;
		pending: boolean;
	} = $props();

	let draft = $state<{ value: number; awaiting?: number }>();
	const value = $derived(draft?.value ?? control.value);
	const label = $derived(control.unit ? `${control.label} (${control.unit})` : control.label);

	function update(next: number) {
		if (next === value) return;
		draft = { value: next };
		onPreview(next);
	}

	function commit(next: number) {
		update(next);
		draft = { value: next, awaiting: settled };
		control.onChange(next);
		onPreviewEnd();
	}
	function cancel() {
		if (!draft || draft.awaiting !== undefined) return;
		draft = undefined;
		onPreview(control.value);
		onPreviewEnd();
	}

	$effect.pre(() => {
		const waiting = draft?.awaiting;
		if (
			waiting !== undefined &&
			!pending &&
			(settled !== waiting || draft?.value === control.value)
		)
			draft = undefined;
	});
</script>

<svelte:window onpointercancel={cancel} />

<Slider
	{label}
	min={control.min}
	max={control.max}
	step={control.step}
	bind:value={() => value, update}
	onCommit={commit}
/>
