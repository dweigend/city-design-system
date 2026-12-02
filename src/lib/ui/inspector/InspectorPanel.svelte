<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Accordion } from '../accordion';
	import { Button } from '../button';
	import { IconButton } from '../icon-button';
	import { Select } from '../select';
	import { Switch } from '../switch';
	import InspectorSlider from './InspectorSlider.svelte';
	import type { InspectorGroup } from './types';

	interface Props {
		/** A unique accessible name for this panel. */
		label?: string;
		groups: readonly InspectorGroup[];
		/** Bind the open group IDs. Omit to open the first group initially. */
		open?: string[];
		/** Render a preset selector above the controls. */
		preset?: Snippet;
		/** Show the inspector override status. */
		modified?: boolean;
		/** Show the reset action. Defaults to the inspector override status. */
		canReset?: boolean;
		onReset?: () => void;
		/** Portal container for choice menus, for example in fullscreen. */
		portalTo?: string | Element;
	}

	let {
		label = 'Inspector',
		groups,
		open = $bindable(),
		preset,
		modified = false,
		canReset,
		onReset,
		portalTo
	}: Props = $props();

	const items = $derived(groups.map(({ id, label }) => ({ value: id, label })));
	const openGroups = $derived(open ?? items.slice(0, 1).map(({ value }) => value));
	const showReset = $derived((canReset ?? modified) && onReset !== undefined);
	let panelRoot: HTMLDivElement;

	function setOpenGroups(next: string[]) {
		open = next;
	}

	function choiceId(value: string | number) {
		// Select accepts string IDs. Keep 1 and '1' distinct and reserve the empty ID.
		return `${typeof value}:${value}`;
	}

	function reset() {
		panelRoot.focus();
		onReset?.();
	}
</script>

<div class="inspector-panel" role="group" aria-label={label} tabindex="-1" bind:this={panelRoot}>
	{#if preset}
		<div class="inspector-preset">{@render preset()}</div>
	{/if}
	<Accordion type="multiple" {items} bind:value={() => openGroups, setOpenGroups}>
		{#snippet panel(id)}
			{@const group = groups.find((group) => group.id === id)}
			{#if group}
				<div class="inspector-controls">
					{#each group.controls as control (control.id)}
						{#if control.kind === 'number'}
							<InspectorSlider {control} />
						{:else if control.kind === 'boolean'}
							<Switch
								label={control.label}
								disabled={control.disabled}
								bind:checked={() => control.value, control.onChange}
							/>
						{:else}
							<Select
								label={control.label}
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
			{/if}
		{/snippet}
	</Accordion>
	<div class="inspector-status" data-visible={modified || showReset}>
		<span class="small" class:inspector-visually-hidden={!modified} role="status">
			{modified ? 'Modified by inspector' : ''}
		</span>
		{#if showReset}
			<IconButton label="Reset to preset" icon="reset" size="s" onclick={reset} />
		{/if}
	</div>
</div>
