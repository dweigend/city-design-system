<script lang="ts">
	import { Accordion as Primitive } from 'bits-ui';
	import type { Snippet } from 'svelte';

	interface Props {
		/** A unique accessible name, such as "River valley controls". */
		label: string;
		/** Bind the open section IDs. Sections are independently collapsible. */
		open?: string[];
		/** Hide the sections and keep only the header, for example over a fullscreen view. */
		collapsed?: boolean;
		/** Always-visible header actions, such as fullscreen and hide. */
		actions?: Snippet;
		/** Primary controls shown flat above the sections, without a section heading. */
		lead?: Snippet;
		/** SidebarSection children in display order. */
		children: Snippet;
	}

	let {
		label,
		open = $bindable([]),
		collapsed = false,
		actions,
		lead,
		children
	}: Props = $props();
</script>

<aside class="sidebar" aria-label={label} data-collapsed={collapsed}>
	{#if actions}
		<div class="sidebar-head">{@render actions()}</div>
	{/if}
	<div class="sidebar-body" hidden={collapsed}>
		{#if lead}
			<div class="sidebar-lead">{@render lead()}</div>
		{/if}
		<Primitive.Root class="control-accordion sidebar-sections" type="multiple" bind:value={open}>
			{@render children()}
		</Primitive.Root>
	</div>
</aside>
