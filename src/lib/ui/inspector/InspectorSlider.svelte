<script lang="ts">
	import { Slider } from '../slider';
	import type { InspectorNumberControl } from './types';

	let { control }: { control: InspectorNumberControl } = $props();
	let draft = $state<{ base: number; value: number } | null>(null);
	const label = $derived(control.unit ? `${control.label} (${control.unit})` : control.label);

	function readValue() {
		if (control.commit === 'release' && draft?.base === control.value) return draft.value;
		return control.value;
	}

	function updateValue(value: number) {
		if (control.commit === 'release') {
			draft = { base: control.value, value };
		} else if (value !== control.value) {
			control.onChange(value);
		}
	}

	function commitValue() {
		const value = readValue();
		draft = null;
		if (control.commit === 'release' && value !== control.value) control.onChange(value);
	}
</script>

<Slider
	{label}
	min={control.min}
	max={control.max}
	step={control.step}
	bind:value={readValue, updateValue}
	onCommit={commitValue}
/>
