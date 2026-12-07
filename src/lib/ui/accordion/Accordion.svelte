<script lang="ts">
	import { defaults } from '../../../config/accordion';
	import { Accordion as Primitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { Icon } from '../icon';

	type Props = {
		/** Rows in order, such as [{ value: 'survey', label: 'Survey notes' }]. */
		items: readonly { value: string; label: string; disabled?: boolean }[];
		/** Render details by row ID, for example {#snippet panel(row)}. */
		panel: Snippet<[string]>;
	} & ({ type?: 'single'; value?: string } | { type: 'multiple'; value?: string[] });

	let { items, type = 'single', value = $bindable(), panel }: Props = $props();
	const closedRows: string[] = [];
</script>

{#snippet rows()}
	{#each items as item (item.value)}
		<Primitive.Item value={item.value} disabled={item.disabled}>
			<Primitive.Header class="control-accordion-heading" level={defaults.accordionHeadingLevel}>
				<Primitive.Trigger class="control control-accordion-trigger">
					{item.label}
					<Icon name="chevron-down" />
				</Primitive.Trigger>
			</Primitive.Header>
			<Primitive.Content class="control-accordion-panel">
				{@render panel(item.value)}
			</Primitive.Content>
		</Primitive.Item>
	{/each}
{/snippet}

{#if type === 'multiple'}
	<Primitive.Root
		class="control-accordion"
		type="multiple"
		bind:value={() => (Array.isArray(value) ? value : closedRows), (next) => (value = next)}
	>
		{@render rows()}
	</Primitive.Root>
{:else}
	<Primitive.Root
		class="control-accordion"
		type="single"
		bind:value={() => (typeof value === 'string' ? value : ''), (next) => (value = next)}
	>
		{@render rows()}
	</Primitive.Root>
{/if}
