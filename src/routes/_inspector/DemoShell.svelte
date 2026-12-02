<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { CodeEditor } from '$lib/ui/code-editor';
	import { IconButton } from '$lib/ui/icon-button';
	import { InspectorPanel, KpiList, type InspectorGroup } from '$lib/ui/inspector';
	import { Select } from '$lib/ui/select';
	import { Tabs } from '$lib/ui/tabs';
	import type { DemoSession } from './session.svelte';
	import { toStage } from './session';

	let {
		session,
		groups,
		stage,
		hud,
		mode = 'hero',
		heroLabel,
		telemetry
	}: {
		session: DemoSession;
		groups: readonly InspectorGroup[];
		stage?: Snippet<[ReturnType<typeof toStage>]>;
		hud?: Snippet;
		mode?: 'hero' | 'drawer';
		heroLabel?: string;
		telemetry?: { generationMs?: number; projectionMs?: number; triangles?: number };
	} = $props();

	let root = $state<HTMLElement>();
	let fullscreen = $state(false);
	let supported = $state(false);
	let fullscreenButton = $state<HTMLElement | null>(null);
	let fullscreenFailed = $state(false);
	const snapshot = $derived(session.snapshot);
	const stageState = $derived(toStage(snapshot));
	const presets = $derived(session.presets.map(({ id, label }) => ({ value: id, label })));
	const panels = [
		{ value: 'inspector', label: 'Inspector', icon: 'sliders' },
		{ value: 'code', label: 'Code', icon: 'code' }
	] as const;

	onMount(() => {
		supported = document.fullscreenEnabled && typeof root?.requestFullscreen === 'function';
	});

	function syncFullscreen() {
		const next = !!root && document.fullscreenElement === root;
		if (fullscreen && !next) fullscreenButton?.focus({ preventScroll: true });
		fullscreen = next;
	}

	async function toggleFullscreen() {
		fullscreenFailed = false;
		try {
			if (fullscreen) await document.exitFullscreen();
			else await root?.requestFullscreen();
		} catch {
			fullscreenFailed = true;
		}
	}

	function exitOnEscape(event: KeyboardEvent) {
		if (fullscreen && event.key === 'Escape' && !event.defaultPrevented) {
			event.preventDefault();
			void toggleFullscreen();
		}
	}
</script>

<svelte:document onfullscreenchange={syncFullscreen} onkeydown={exitOnEscape} />

<section
	class="demo-shell"
	class:chapter-hero={heroLabel !== undefined}
	aria-label={heroLabel ?? 'Demo inspector'}
	data-mode={mode}
	data-code-open={snapshot.codeOpen}
	data-generation-ms={telemetry?.generationMs?.toFixed(2)}
	data-projection-ms={telemetry?.projectionMs?.toFixed(2)}
	data-triangles={telemetry?.triangles}
	bind:this={root}
>
	<div class="demo-toolbar cluster">
		{@render hud?.()}
		{#if supported && mode === 'hero'}
			<IconButton
				bind:ref={fullscreenButton}
				icon={fullscreen ? 'minimize' : 'maximize'}
				label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
				onclick={() => void toggleFullscreen()}
			/>
		{/if}
	</div>
	{#if fullscreenFailed}
		<p class="small" role="status">Could not change fullscreen mode.</p>
	{/if}
	<div class="demo-layout">
		{#if stage && mode === 'hero'}
			<div class="demo-stage" aria-busy={snapshot.pending}>{@render stage(stageState)}</div>
		{/if}
		<div class="demo-side">
			<Tabs
				label="Demo panel"
				items={panels}
				bind:value={
					() => (snapshot.codeOpen ? 'code' : 'inspector'),
					(value: string) => session.setCodeOpen(value === 'code')
				}
			>
				{#snippet panel(id)}
					{#if id === 'code'}
						{#if snapshot.codeOpen}
							<CodeEditor
								source={snapshot.source}
								diagnostics={snapshot.diagnostics}
								onChange={(source: string) => session.editSource(source)}
							/>
						{/if}
					{:else}
						<InspectorPanel
							{groups}
							modified={snapshot.modified}
							canReset={snapshot.canReset}
							onReset={() => session.reset()}
							portalTo={fullscreen ? root : undefined}
						>
							{#snippet preset()}
								<Select
									label="Preset"
									items={presets}
									portalTo={fullscreen ? root : undefined}
									bind:value={() => snapshot.preset.id, (id: string) => session.selectPreset(id)}
								/>
							{/snippet}
						</InspectorPanel>
					{/if}
				{/snippet}
			</Tabs>
			{#if snapshot.frame.readings.length}
				<KpiList readings={snapshot.frame.readings} />
			{/if}
			{#if !snapshot.codeOpen && snapshot.diagnostics.length}
				<p class="small" role="status">{snapshot.diagnostics[0].message}</p>
			{/if}
		</div>
	</div>
</section>
