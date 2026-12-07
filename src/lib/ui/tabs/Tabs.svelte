<script lang="ts">
	import { defaults } from '../../../config/tabs';
	import { Tabs as Primitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { Icon, type IconName } from '../icon';

	interface Props {
		/** Name the tab list, for example "Drawing sections". */
		label: string;
		/** Sections in order, such as [{ value: 'plan', label: 'Plan' }]. An icon replaces the visible label. */
		items: readonly { value: string; label: string; icon?: IconName; disabled?: boolean }[];
		/** Bind the active section ID, for example bind:value={section}. */
		value: string;
		/** Render a section by ID, for example {#snippet panel(section)}. */
		panel: Snippet<[string]>;
		/** Place the tab list and panels separately within the same tab group. */
		layout?: Snippet<[Snippet, Snippet]>;
	}

	let { label, items, value = $bindable(), panel, layout }: Props = $props();
</script>

{#snippet tabList()}
	<Primitive.List class="control-tabs-list" aria-label={label}>
		{#each items as item, index (item.value)}
			{#if item.icon}
				<Primitive.Trigger
					class="control control-tab"
					data-icon=""
					value={item.value}
					disabled={item.disabled}
					aria-label={item.label}
					title={item.label}
				>
					<Icon name={item.icon} />
				</Primitive.Trigger>
			{:else}
				<Primitive.Trigger class="control control-tab" value={item.value} disabled={item.disabled}>
					<span class="data" aria-hidden="true"
						>{String(index + 1).padStart(defaults.tabNumberDigits, '0')}</span
					>
					{item.label}
				</Primitive.Trigger>
			{/if}
		{/each}
	</Primitive.List>
{/snippet}

{#snippet panels()}
	{#each items as item (item.value)}
		<Primitive.Content class="control-tab-panel" value={item.value}>
			{@render panel(item.value)}
		</Primitive.Content>
	{/each}
{/snippet}

<Primitive.Root class="control-tabs" bind:value>
	{#if layout}
		{@render layout(tabList, panels)}
	{:else}
		{@render tabList()}
		{@render panels()}
	{/if}
</Primitive.Root>
