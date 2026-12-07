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
		/** Distance between values and arrow-key changes, for example 1. */
		step: number;
		/** Bind the current number, for example bind:value={height}. */
		value: number;
		/** Valid default stop to keep reachable even when it sits between steps. */
		defaultValue?: number;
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
		defaultValue,
		valueText,
		onCommit,
		disabled
	}: Props = $props();

	const resolvedStep = $derived.by((): number | number[] => {
		// Exact values match schema snapping from min, including a reachable capped endpoint.
		const last = Math.round((max - min) / step);
		if (!Number.isFinite(last) || last < 0 || last > defaults.maxDiscreteSteps) return step;
		const values = Array.from({ length: last + 1 }, (_, index) =>
			Math.min(max, min + index * step)
		);
		const include = (candidate: number | undefined) => {
			if (candidate === undefined || values.includes(candidate)) return;
			const index = Math.round((candidate - min) / step);
			const nearest = values[index];
			const distance = nearest === undefined ? Infinity : Math.abs(candidate - nearest);
			const precision =
				nearest === undefined
					? 0
					: Number.EPSILON * Math.max(Math.abs(min), Math.abs(nearest), step);
			// A floating-point alias shares its nearest keyboard stop.
			if (distance <= precision && distance < step / 2) values[index] = candidate;
			else values.push(candidate);
		};
		include(defaultValue);
		include(value);
		return values.sort((a, b) => a - b);
	});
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
		step={resolvedStep}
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
