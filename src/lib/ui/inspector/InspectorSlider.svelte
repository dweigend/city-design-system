<script lang="ts">
	import { Slider } from '../slider';
	import type { InspectorNumberControl } from './types';

	let { control }: { control: InspectorNumberControl } = $props();
	let draft = $state<{ base: number; value: number } | null>(null);
	let editKey: string | undefined;
	const sliderKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
	const label = $derived(control.unit ? `${control.label} (${control.unit})` : control.label);
	const activeDraft = $derived(
		control.commit === 'release' && draft?.base === control.value ? draft : null
	);

	function decimalPlaces(number: number) {
		const [mantissa, exponent = '0'] = String(number).split('e');
		return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
	}

	function widgetValue(value: number) {
		const { min, max, step } = control;
		const digits = Math.max(decimalPlaces(step), decimalPlaces(min));
		const fixedLimit = /* Exact arithmetic: Number.toFixed fraction digit limit. */ 100;
		if (digits > fixedLimit) return value;
		const rounded = Number(value.toFixed(digits));
		if (rounded === value) return value;
		const bounded = Math.max(min, Math.min(max, rounded));
		const snapped = Math.min(max, min + Math.round((bounded - min) / step) * step);
		return value !== max && Object.is(snapped, value) ? rounded : value;
	}

	function readValue() {
		return widgetValue(activeDraft?.value ?? control.value);
	}

	function updateValue(value: number) {
		if (control.disabled) return;
		if (control.commit === 'release') {
			draft = { base: control.value, value };
		} else if (value !== widgetValue(control.value)) {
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
		if (!control.disabled && control.onCommit && sliderKeys.includes(event.key))
			editKey = event.key;
	}

	function finishKeyEdit(event: KeyboardEvent) {
		if (event.key !== editKey) return;
		editKey = undefined;
		commitValue();
	}

	function cancelKeyEdit() {
		if (editKey === undefined) return;
		editKey = undefined;
		draft = null;
	}
</script>

<div
	role="presentation"
	onkeydowncapture={startKeyEdit}
	onkeyup={finishKeyEdit}
	onpointerdowncapture={cancelKeyEdit}
	onfocusout={cancelKeyEdit}
>
	<Slider
		{label}
		disabled={control.disabled}
		min={control.min}
		max={control.max}
		step={control.step}
		valueText={activeDraft ? undefined : control.displayValue}
		bind:value={readValue, updateValue}
		onCommit={() => {
			// Bits UI commits on keydown. Explicit finish callbacks wait for keyup.
			if (editKey === undefined) commitValue();
		}}
	/>
</div>
