<script lang="ts">
	import { Button } from '../button';
	import { Select } from '../select';
	import { Switch } from '../switch';
	import InspectorSlider from './InspectorSlider.svelte';
	import type { InspectorGroup } from './types';

	interface Props {
		/** The group whose controls and actions to show. */
		group: InspectorGroup;
		/** Portal container for choice menus, for example in fullscreen. */
		portalTo?: string | Element;
	}

	let { group, portalTo }: Props = $props();

	function choiceId(value: string | number) {
		// Select accepts string IDs. Keep 1 and '1' distinct and reserve the empty ID.
		return `${typeof value}:${value}`;
	}
</script>

<div class="inspector-controls">
	{#each group.controls as control (control.id)}
		{#if control.kind === 'number'}
			{#key control.dispatchId}
				<InspectorSlider {control} />
			{/key}
		{:else if control.kind === 'boolean'}
			<Switch
				label={control.label}
				disabled={control.disabled}
				bind:checked={() => control.value, control.onChange}
			/>
		{:else}
			<Select
				label={control.label}
				disabled={control.disabled}
				items={control.options.map((option) => ({
					...option,
					value: choiceId(option.value)
				}))}
				{portalTo}
				bind:value={
					() => choiceId(control.value),
					(id) => {
						const option = control.options.find((option) => choiceId(option.value) === id);
						if (option && !option.disabled) control.onChange(option.value);
					}
				}
			/>
		{/if}
	{/each}
	{#if group.actions?.length}
		<div class="cluster">
			{#each group.actions as action (action.id)}
				<Button label={action.label} disabled={action.disabled} onclick={action.onClick} />
			{/each}
		</div>
	{/if}
</div>
