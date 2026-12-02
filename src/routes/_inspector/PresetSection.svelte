<script lang="ts">
	import { IconButton } from '$lib/ui/icon-button';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';

	let {
		items,
		value,
		select,
		reset,
		modified,
		canReset,
		portalTo
	}: {
		items: readonly { value: string; label: string }[];
		value: string;
		select: (value: string) => void;
		reset: () => void;
		modified: boolean;
		canReset?: boolean;
		portalTo?: HTMLElement;
	} = $props();

	let trigger = $state<HTMLButtonElement | null>(null);
	const showReset = $derived(canReset ?? modified);

	function resetPreset() {
		trigger?.focus();
		reset();
	}
</script>

<SidebarSection value="preset" label="Preset">
	<div class="sidebar-preset">
		<Select label="Preset" {items} {portalTo} bind:ref={trigger} bind:value={() => value, select} />
		{#if modified || showReset}
			<div class="sidebar-status">
				<span class="small" role="status">{modified ? 'Modified by inspector' : ''}</span>
				{#if showReset}
					<IconButton label="Reset to preset" icon="reset" size="s" onclick={resetPreset} />
				{/if}
			</div>
		{/if}
	</div>
</SidebarSection>
