<script lang="ts">
	import { Accordion as Primitive } from 'bits-ui';
	import type { Snippet } from 'svelte';

	interface Props {
		label: string;
		open?: string[];
		collapsed?: boolean;
		actions?: Snippet;
		lead?: Snippet;
		children: Snippet;
	}

	let { label, open = $bindable([]), collapsed = false, actions, lead, children }: Props = $props();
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
