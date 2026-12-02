<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { CodeEditor } from '$lib/ui/code-editor';
	import { IconButton } from '$lib/ui/icon-button';
	import { formatReading, InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { Select } from '$lib/ui/select';
	import { Sidebar, SidebarSection } from '$lib/ui/sidebar';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { viewItems } from '../view-icons';
	import { provideCameraReset } from './camera-reset.svelte';
	import type { DemoSession } from './session.svelte';
	import { toStage } from './session';

	let {
		session,
		groups,
		stage,
		sections,
		openSections = [],
		heroLabel,
		telemetry
	}: {
		session: DemoSession;
		groups: readonly InspectorGroup[];
		stage: Snippet<[ReturnType<typeof toStage>]>;
		/** Chapter sections, such as a seed, placed after View in the same sidebar. */
		sections?: Snippet;
		/** Chapter section IDs that start open beside View, Preset and the first group. */
		openSections?: readonly string[];
		heroLabel?: string;
		telemetry?: { generationMs?: number; projectionMs?: number; triangles?: number };
	} = $props();

	const CODE = 'code';
	let root = $state<HTMLElement>();
	let fullscreen = $state(false);
	let supported = $state(false);
	let hidden = $state(false);
	let fullscreenButton = $state<HTMLElement | null>(null);
	let presetSection = $state<HTMLElement>();
	let fullscreenFailed = $state(false);
	// Open sections apart from Code, whose state belongs to the session. Until the reader picks,
	// View, Preset and the current first group are open.
	let chosen = $state<string[]>();
	const open = $derived(
		chosen ?? ['view', ...openSections, 'preset', ...groups.slice(0, 1).map(({ id }) => id)]
	);
	const camera = provideCameraReset();
	const snapshot = $derived(session.snapshot);
	const stageState = $derived(toStage(snapshot));
	const presets = $derived(session.presets.map(({ id, label }) => ({ value: id, label })));
	const portalTo = $derived(fullscreen ? root : undefined);
	const label = $derived(`${heroLabel ?? 'Demo'} controls`);

	onMount(() => {
		supported = document.fullscreenEnabled && typeof root?.requestFullscreen === 'function';
	});

	function setOpen(next: string[]) {
		chosen = next.filter((id) => id !== CODE);
		const code = next.includes(CODE);
		if (code !== snapshot.codeOpen) session.setCodeOpen(code);
	}

	function syncFullscreen() {
		const next = !!root && document.fullscreenElement === root;
		if (fullscreen && !next) fullscreenButton?.focus({ preventScroll: true });
		fullscreen = next;
		if (!next) hidden = false;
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

	function resetPreset() {
		presetSection?.focus();
		session.reset();
	}
</script>

<svelte:document onfullscreenchange={syncFullscreen} onkeydown={exitOnEscape} />

<section
	class="demo-shell"
	class:chapter-hero={heroLabel !== undefined}
	aria-label={heroLabel ?? 'Demo'}
	data-code-open={snapshot.codeOpen}
	data-generation-ms={telemetry?.generationMs?.toFixed(2)}
	data-projection-ms={telemetry?.projectionMs?.toFixed(2)}
	data-triangles={telemetry?.triangles}
	bind:this={root}
>
	<div class="demo-stage" aria-busy={snapshot.pending}>{@render stage(stageState)}</div>
	<Sidebar
		{label}
		collapsed={hidden}
		bind:open={() => (snapshot.codeOpen ? [...open, CODE] : open), setOpen}
	>
		{#snippet actions()}
			<span class="sidebar-title label">{heroLabel ?? 'Demo'}</span>
			{#if fullscreen}
				<IconButton
					icon={hidden ? 'panel-open' : 'panel-close'}
					label={hidden ? 'Show controls' : 'Hide controls'}
					onclick={() => (hidden = !hidden)}
				/>
			{/if}
			{#if supported}
				<IconButton
					bind:ref={fullscreenButton}
					icon={fullscreen ? 'minimize' : 'maximize'}
					label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
					onclick={() => void toggleFullscreen()}
				/>
			{/if}
		{/snippet}
		<SidebarSection value="view" label="View">
			<div class="cluster sidebar-row">
				<ToggleGroup
					label="View"
					items={viewItems}
					bind:value={
						() => snapshot.view, (value) => session.setView(value === 'plan' ? 'plan' : 'iso')
					}
				/>
				<IconButton
					icon="locate-fixed"
					label="Reset view"
					disabled={!camera.reset}
					onclick={() => camera.reset?.()}
				/>
			</div>
		</SidebarSection>
		{@render sections?.()}
		<SidebarSection value="preset" label="Preset">
			<div class="sidebar-preset" tabindex="-1" bind:this={presetSection}>
				<Select
					label="Preset"
					items={presets}
					{portalTo}
					bind:value={() => snapshot.preset.id, (id: string) => session.selectPreset(id)}
				/>
				{#if snapshot.modified || snapshot.canReset}
					<div class="sidebar-status">
						<span class="small" role="status">
							{snapshot.modified ? 'Modified by inspector' : ''}
						</span>
						{#if snapshot.canReset}
							<IconButton label="Reset to preset" icon="reset" size="s" onclick={resetPreset} />
						{/if}
					</div>
				{/if}
			</div>
		</SidebarSection>
		{#each groups as group (group.id)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
			</SidebarSection>
		{/each}
		<SidebarSection value={CODE} label="Code">
			<!-- The editor loads only once the reader opens Code. -->
			{#if snapshot.codeOpen}
				<CodeEditor
					source={snapshot.source}
					diagnostics={snapshot.diagnostics}
					onChange={(source: string) => session.editSource(source)}
				/>
			{/if}
		</SidebarSection>
	</Sidebar>
	<!-- Measurements stay off screen: browser checks read the model through this telemetry. -->
	<div class="demo-readings" hidden>
		{#each snapshot.frame.readings as reading (reading.id)}
			<data data-reading={reading.label} value={reading.value ?? ''}
				>{reading.value === null ? '' : formatReading(reading.value, reading)}</data
			>
		{/each}
	</div>
	{#if fullscreenFailed}
		<p class="small" role="status">Could not change fullscreen mode.</p>
	{/if}
	{#if !snapshot.codeOpen && snapshot.diagnostics.length}
		<p class="small demo-diagnostic" role="status">{snapshot.diagnostics[0].message}</p>
	{/if}
</section>
