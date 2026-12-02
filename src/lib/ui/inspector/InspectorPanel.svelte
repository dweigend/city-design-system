<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Accordion } from '../accordion';
	import { IconButton } from '../icon-button';
	import InspectorControls from './InspectorControls.svelte';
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
				<InspectorControls {group} {portalTo} />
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
