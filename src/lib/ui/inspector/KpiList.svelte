<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { KpiReading } from './types';

	interface Props {
		label?: string;
		readings: readonly KpiReading[];
		legend?: Snippet;
	}

	let { label = 'Measurements', readings, legend }: Props = $props();

	function format(value: string | number, { precision, unit }: KpiReading) {
		const digits =
			precision === undefined
				? undefined
				: { minimumFractionDigits: precision, maximumFractionDigits: precision };
		const display = typeof value === 'number' ? value.toLocaleString('en', digits) : value;
		return unit ? `${display}\u00a0${unit}` : display;
	}
</script>

<div class="inspector-kpis" role="group" aria-label={label}>
	<dl>
		{#each readings as reading (reading.id)}
			<div class="inspector-kpi">
				<dt class="label">{reading.label}</dt>
				<dd class="data">
					{#if reading.value === null}
						<span aria-hidden="true">—</span><span class="inspector-visually-hidden">Pending</span>
					{:else}
						{format(reading.value, reading)}
					{/if}
				</dd>
			</div>
		{/each}
	</dl>
	{#if legend}
		<div class="inspector-legend">{@render legend()}</div>
	{/if}
</div>
