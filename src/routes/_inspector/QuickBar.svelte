<script lang="ts">
	import type { Snippet } from 'svelte';
	import { IconButton } from '$lib/ui/icon-button';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { viewItems } from '../view-icons';

	interface Props {
		/** Accessible name of the bar, such as "Module study quick settings". */
		label: string;
		view: string;
		setView: (value: string) => void;
		/** Frames the scene again; absent while the stage has not published its camera. */
		resetView?: () => void;
		fullscreen: boolean;
		/** Whether the browser can show the demo in fullscreen. */
		supported: boolean;
		toggleFullscreen: () => void;
		/** The fullscreen button, so focus can return to it after fullscreen ends. */
		fullscreenButton?: HTMLElement | null;
		/** Whether the settings sheet under the bar is open. */
		settingsOpen: boolean;
		/** Chapter actions between view and fullscreen, such as a graph toggle. */
		actions?: Snippet<[portalTo: HTMLElement | undefined]>;
		portalTo?: HTMLElement;
		/** Called when an action opens a panel under the bar, the sheet or a chapter panel. */
		onPanelOpen: () => void;
	}

	let {
		label,
		view,
		setView,
		resetView,
		fullscreen,
		supported,
		toggleFullscreen,
		fullscreenButton = $bindable(null),
		settingsOpen = $bindable(),
		actions,
		portalTo,
		onPanelOpen
	}: Props = $props();
	let bar = $state<HTMLElement>();

	// The chapter owns its panels, so the bar watches every action that reports an open panel.
	// A hidden bar, as on a desktop, leaves the page where it is.
	$effect(() => {
		const shown = bar;
		if (!shown) return;
		const observer = new MutationObserver((changes) => {
			const opened = changes.some(({ target }) => (target as Element).ariaExpanded === 'true');
			if (opened && shown.checkVisibility()) onPanelOpen();
		});
		observer.observe(shown, { subtree: true, attributeFilter: ['aria-expanded'] });
		return () => observer.disconnect();
	});
</script>

<div class="demo-quick-bar" role="group" aria-label={label} bind:this={bar}>
	<div class="demo-quick-group">
		<ToggleGroup label="View" items={viewItems} bind:value={() => view, setView} />
		<IconButton
			icon="locate-fixed"
			label="Reset view"
			disabled={!resetView}
			onclick={() => resetView?.()}
		/>
	</div>
	<div class="demo-quick-group">
		{@render actions?.(portalTo)}
		{#if supported}
			<IconButton
				bind:ref={fullscreenButton}
				icon={fullscreen ? 'minimize' : 'maximize'}
				label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
				onclick={toggleFullscreen}
			/>
		{/if}
		<IconButton
			icon="sliders"
			label="Settings"
			expanded={settingsOpen}
			onclick={() => (settingsOpen = !settingsOpen)}
		/>
	</div>
</div>
