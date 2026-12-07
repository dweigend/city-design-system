<script lang="ts">
	import { defaults } from '../../../config/slider';
	import { Slider as Primitive } from 'bits-ui';

	interface Props {
		/** Visible label, for example "Height". */
		label: string;
		/** Lowest value, for example 0. */
		min: number;
		/** Highest value, for example 10. */
		max: number;
		/** Distance between values, or an array of allowed values. */
		step: number | number[];
		/** Bind the current number, for example bind:value={height}. */
		value: number;
		/** Text shown and announced in place of the number, for example "1.03 s" for a position. */
		valueText?: string;
		/** Called when pointer or keyboard adjustment is committed. */
		onCommit?: (value: number) => void;
		/** Prevents interaction when true. */
		disabled?: boolean;
	}

	const id = $props.id();
	const readValue = new Intl.NumberFormat('en', {
		maximumFractionDigits: defaults.sliderValueFractionDigits,
		useGrouping: false
	});
	let {
		label,
		min,
		max,
		step,
		value = $bindable(),
		valueText,
		onCommit,
		disabled
	}: Props = $props();
</script>

<div class="control-slider-field">
	<div class="control-slider-head">
		<span class="label" {id}>{label}</span>
		<span class="data control-slider-value" aria-hidden="true"
			>{valueText ?? readValue.format(value)}</span
		>
	</div>
	<Primitive.Root
		class="control-slider"
		type="single"
		thumbPositioning="exact"
		onValueCommit={onCommit}
		{disabled}
		{min}
		{max}
		{step}
		bind:value
	>
		<span class="control-slider-track"></span>
		<Primitive.Range class="control-slider-range" />
		<Primitive.Thumb
			class="control-slider-thumb"
			aria-labelledby={id}
			aria-valuetext={valueText}
			index={/* Exact arithmetic: the only slider thumb is first. */ 0}
		/>
	</Primitive.Root>
</div>
