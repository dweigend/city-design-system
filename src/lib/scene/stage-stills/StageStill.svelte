<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { StageStills } from './stage-stills';

	interface Props {
		/** The controller shared by every still on the page. */
		stills: StageStills;
		/** One of the ids the controller was created with. */
		id: string;
		/** Describes the picture for readers who cannot see it. */
		label: string;
		/** A control that toggles the live stage, placed in a corner of the frame. */
		controls?: Snippet<[{ live: boolean; toggle: () => void }]>;
	}

	let { stills, id, label, controls }: Props = $props();
	let corner = $state<HTMLElement>();
	const status = $derived(stills.states[id] ?? 'pending');
	const live = $derived(status === 'live');
	const usable = $derived(status !== 'failed' && stills.phase !== 'unavailable');

	function toggle() {
		if (live) stills.release();
		else stills.activate(id);
	}

	function hover(event: PointerEvent, inside: boolean) {
		if (event.pointerType === 'mouse') stills.hover(id, inside);
	}

	/** Keyboard focus that leaves the frame ends the live view, as a leaving pointer does. */
	function leaveWithFocus(event: FocusEvent & { currentTarget: HTMLElement }) {
		const next = event.relatedTarget;
		if (!(next instanceof Node && event.currentTarget.contains(next))) stills.leave(id);
	}

	function leaveOnEscape(event: KeyboardEvent) {
		if (!live || event.key !== 'Escape') return;
		event.preventDefault();
		stills.release();
		corner?.querySelector<HTMLElement>('[aria-label]')?.focus();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="frame stage-still"
	data-state={status}
	{@attach stills.frame(id)}
	onpointerenter={(event) => hover(event, true)}
	onpointerleave={(event) => hover(event, false)}
	onkeydown={leaveOnEscape}
	onfocusout={leaveWithFocus}
>
	<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
	<canvas role="img" aria-label={label} aria-hidden={live} {@attach stills.image(id)}></canvas>
	{#if status === 'failed'}
		<p class="small" role="status">Could not load this view.</p>
	{/if}
	{#if controls && usable}
		<div class="stage-still-controls" bind:this={corner}>
			{@render controls({ live, toggle })}
		</div>
	{/if}
</div>
