<script lang="ts">
	import { resolveSliderStops, Slider, stepSliderValue } from '../slider';
	import type { InspectorNumberControl } from './types';

	let { control }: { control: InspectorNumberControl } = $props();
	let draft = $state<{ base: number; value: number; dispatchId?: string } | null>(null);
	let editKey: string | undefined;
	const sliderKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
	const label = $derived(control.unit ? `${control.label} (${control.unit})` : control.label);
	const activeDraft = $derived(
		control.commit === 'release' &&
			draft?.base === control.value &&
			draft.dispatchId === control.dispatchId
			? draft
			: null
	);
	const value = $derived(activeDraft?.value ?? control.value);
	const stops = $derived(resolveSliderStops(control, value));

	function updateValue(value: number) {
		if (control.disabled) return;
		if (control.commit === 'release') {
			draft = { base: control.value, value, dispatchId: control.dispatchId };
		} else if (value !== control.value) {
			control.onChange(value);
		}
	}

	function commitValue() {
		if (control.disabled) return;
		const value = activeDraft?.value ?? control.value;
		draft = null;
		if (control.onCommit) control.onCommit(value);
		else if (control.commit === 'release' && value !== control.value) control.onChange(value);
	}

	function startKeyEdit(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (control.disabled || !sliderKeys.includes(event.key)) return;
		if (control.onCommit) editKey = event.key;
		if (!stops.bounded || event.shiftKey) return;
		event.preventDefault();
		// Bits UI handles keydown even when the default is prevented.
		event.stopPropagation();
		editKey = event.key;
		updateValue(stepSliderValue(control, value, event.key));
	}

	function finishKeyEdit(event: KeyboardEvent) {
		if (event.key !== editKey) return;
		editKey = undefined;
		commitValue();
	}

	function cancelKeyEdit() {
		editKey = undefined;
	}

	function finishOnBlur() {
		if (editKey === undefined && !activeDraft) return;
		cancelKeyEdit();
		commitValue();
	}
</script>

<div
	role="presentation"
	onkeydowncapture={startKeyEdit}
	onkeyup={finishKeyEdit}
	onpointerdowncapture={cancelKeyEdit}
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
