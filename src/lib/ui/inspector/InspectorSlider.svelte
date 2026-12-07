<script lang="ts">
	import { resolveSliderStops, Slider, stepSliderValue } from '../slider';
	import type { InspectorNumberControl } from './types';
	let { control }: { control: InspectorNumberControl } = $props();
	let draft = $state<{ base: number; value: number; dispatchId?: string } | null>(null);
	let editKey: string | undefined;
	const sliderKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
	const label = $derived(control.unit ? `${control.label} (${control.unit})` : control.label);
	const activeDraft = $derived(
		draft?.base === control.value &&
			draft.dispatchId === control.dispatchId &&
			control.commit === 'release'
	);
	const value = $derived(activeDraft ? (draft?.value ?? control.value) : control.value);
	const stops = $derived(resolveSliderStops(control, value));
	function updateValue(value: number) {
		if (control.disabled) return;
		if (control.commit === 'release')
			draft = { base: control.value, value, dispatchId: control.dispatchId };
		else if (value !== control.value) control.onChange(value);
	}
	function commitValue() {
		if (control.disabled) return;
		const committed = value;
		draft = null;
		if (control.onCommit) control.onCommit(committed);
		else if (control.commit === 'release' && committed !== control.value)
			control.onChange(committed);
	}
	function startKeyEdit(event: KeyboardEvent) {
		const modified = event.metaKey || event.ctrlKey || event.altKey;
		if (modified || control.disabled || !sliderKeys.includes(event.key)) return;
		if (control.onCommit) editKey = event.key;
		if (!stops.bounded || event.shiftKey) return;
		event.preventDefault();
		// Bits UI handles keydown even when the default is prevented.
		event.stopPropagation();
		editKey = event.key;
		updateValue(stepSliderValue(control, value, event.key));
	}
	function finishKeyEdit(event: KeyboardEvent) {
		if (event.key === editKey) finishOnBlur();
	}
	function finishOnBlur() {
		if (editKey === undefined && !activeDraft) return;
		editKey = undefined;
		commitValue();
	}
</script>

<div
	role="presentation"
	onkeydowncapture={startKeyEdit}
	onkeyup={finishKeyEdit}
	onpointerdowncapture={() => (editKey = undefined)}
	onfocusout={finishOnBlur}
>
	<Slider
		{label}
		disabled={control.disabled}
		min={control.min}
		max={control.max}
		step={stops.stops}
		valueText={activeDraft ? undefined : control.displayValue}
		bind:value={() => value, updateValue}
		onCommit={() => {
			// Bits UI commits on keydown. Explicit finish callbacks wait for keyup.
			if (editKey === undefined) commitValue();
		}}
	/>
</div>
