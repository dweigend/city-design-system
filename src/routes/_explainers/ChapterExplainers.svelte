<script lang="ts">
	import { onMount } from 'svelte';
	import { createStageStills, StageStill } from '$lib/scene/stage-stills';
	import { StageView } from '$lib/scene/stage-view';
	import { Explainer, ExplainerList } from '$lib/ui/explainer';
	import { IconButton } from '$lib/ui/icon-button';
	import { defaults } from '../../config/explainers';
	import { openExplainers } from './client';
	import { composeScene, type Explainers, type ExplainerScene } from './types';

	// The three explainers of a chapter (UI-3): every mini view starts as a still, and one
	// stage beside the hero's serves all of them.
	let { landscape = false, open, items }: Explainers = $props();

	const heading = $props.id();
	// svelte-ignore state_referenced_locally
	const stills = createStageStills(items.map(({ id }) => id));
	let section = $state<HTMLElement>();
	let requested = $state(false);
	const phase = $derived(stills.phase === 'idle' && requested ? 'warming' : stills.phase);
	const scene = $derived(stills.stage);

	function receive(id: string, received: ExplainerScene | Error) {
		const item = items.find((candidate) => candidate.id === id);
		if (!item) return;
		try {
			stills.setScene(id, received instanceof Error ? received : composeScene(item, received));
		} catch (error) {
			stills.setScene(id, error instanceof Error ? error : new Error(String(error)));
		}
	}

	onMount(() => {
		if (!section) return;
		let intersecting = false;
		let started = false;
		let cancel: (() => void) | undefined;
		let client: ReturnType<typeof openExplainers> | undefined;
		const listeners = new AbortController();

		function start() {
			started = true;
			client = openExplainers(
				open,
				items.map(({ id }) => id),
				receive
			);
			update();
		}

		/** The hero keeps the first frames: scenes start once the main thread is idle. */
		function request() {
			requested = true;
			if (typeof requestIdleCallback === 'function') {
				const handle = requestIdleCallback(start, { timeout: defaults.explainerIdleTimeoutMs });
				cancel = () => cancelIdleCallback(handle);
			} else {
				const handle = setTimeout(start);
				cancel = () => clearTimeout(handle);
			}
		}

		function update() {
			const near =
				intersecting && document.visibilityState === 'visible' && !document.fullscreenElement;
			if (near && !requested) request();
			if (started) stills.setNear(near);
		}

		const reach = new IntersectionObserver(
			([entry]) => {
				intersecting = entry.isIntersecting;
				update();
			},
			{ rootMargin: `${defaults.explainerReachViewports * 100}% 0px` }
		);
		reach.observe(section);
		for (const type of ['visibilitychange', 'fullscreenchange'])
			document.addEventListener(type, update, { signal: listeners.signal });
		return () => {
			reach.disconnect();
			listeners.abort();
			cancel?.();
			client?.close();
		};
	});
</script>

<section
	class="chapter-explainers stack"
	aria-labelledby={heading}
	data-stills={phase}
	bind:this={section}
>
	<h2 id={heading}>How it works</h2>
	{#if phase === 'unavailable'}
		<p class="small" role="status">Use a browser with WebGPU to see the views.</p>
	{/if}
	<ExplainerList label="How it works">
		{#each items as item, index (item.id)}
			<Explainer
				number={String(index + 1).padStart(2, '0')}
				title={item.title}
				text={item.text}
				modules={item.modules}
			>
				{#snippet visual()}
					<StageStill {stills} id={item.id} label={item.label}>
						{#snippet controls({ live, toggle })}
							<IconButton
								icon={live ? 'image' : 'rotate-3d'}
								label={live ? 'Back to still' : 'Explore in 3D'}
								size="s"
								onclick={toggle}
							/>
						{/snippet}
					</StageStill>
				{/snippet}
			</Explainer>
		{/each}
	</ExplainerList>
	<div hidden>
		<div class="stage-still-live" {@attach stills.host}>
			{#if scene}
				<StageView
					{...scene}
					{landscape}
					interactive={stills.live !== undefined}
					onRender={stills.onRender}
					onUnavailable={stills.onUnavailable}
				/>
			{/if}
		</div>
	</div>
</section>
