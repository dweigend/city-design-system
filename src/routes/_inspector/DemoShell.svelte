<script lang="ts">
	import type { DemoTiming } from './demo-wire';
	import { onMount, tick, type Snippet } from 'svelte';
	import { CodeEditor } from '$lib/ui/code-editor';
	import { IconButton } from '$lib/ui/icon-button';
	import type { View } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { Sidebar, SidebarSection } from '$lib/ui/sidebar';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { viewItems } from '../view-icons';
	import { provideCameraReset } from './camera-reset.svelte';
	import PresetControl from './PresetControl.svelte';
	import QuickBar from './QuickBar.svelte';
	import { codeSection, groupSection, readOpenSections, writeOpenSections } from './sections';
	import type { DemoSession } from './session.svelte';

	type Props = {
		view?: View;
		stage: Snippet<[HTMLElement | undefined, Snippet | undefined]>;
		quick?: Snippet<[HTMLElement | undefined]>;
		settingsOpen?: boolean;
		primary?: Snippet<[HTMLElement | undefined]>;
		sections?: Snippet<[portalTo: HTMLElement | undefined]>;
		openSections?: readonly string[];
		heroLabel: string;
		modulePreset?: boolean;
		presetPicker?: boolean;
		timing?: DemoTiming;
		telemetry?: { generationMs?: number; projectionMs?: number; triangles?: number };
	} & (
		| { session: DemoSession; groups: readonly InspectorGroup[] }
		| { session?: never; groups?: never }
	);

	let {
		view = $bindable<View>('iso'),
		stage,
		quick,
		settingsOpen = $bindable(false),
		primary,
		sections,
		openSections = [],
		heroLabel,
		modulePreset = false,
		presetPicker = true,
		timing,
		telemetry,
		session,
		groups = []
	}: Props = $props();

	let root = $state<HTMLElement>();
	let fullscreen = $state(false);
	let supported = $state(false);
	let hidden = $state(false);
	let fullscreenButton = $state<HTMLElement | null>(null);
	let quickFullscreenButton = $state<HTMLElement | null>(null);
	let fullscreenFailed = $state(false);
	// Open sections apart from Code, whose state belongs to the session. Until the reader picks,
	// use the chapter and inspector defaults.
	let chosen = $state<string[]>();
	const inspectorSections = $derived.by(() => {
		const defaults = groups.some(({ defaultOpen }) => defaultOpen !== undefined)
			? groups.filter(({ defaultOpen }) => defaultOpen)
			: groups.slice(0, 1);
		return defaults.map(({ id }) => groupSection(id));
	});
	const open = $derived(chosen ?? [...openSections, ...inspectorSections]);
	const camera = provideCameraReset();
	const snapshot = $derived(session?.snapshot);
	const presets = $derived(session?.presets.map(({ id, label }) => ({ value: id, label })) ?? []);
	const portalTo = $derived(fullscreen ? root : undefined);
	const shownView = $derived(snapshot?.view ?? view);

	function setView(value: string) {
		const next = value === 'plan' ? 'plan' : 'iso';
		if (session) session.setView(next);
		else view = next;
	}

	onMount(() => {
		supported = document.fullscreenEnabled && typeof root?.requestFullscreen === 'function';
	});

	function setOpen(next: string[]) {
		const { sections, codeOpen } = readOpenSections(next);
		chosen = sections;
		if (codeOpen !== snapshot?.codeOpen) session?.setCodeOpen(codeOpen);
	}

	function setHidden(value: boolean) {
		hidden = value;
		if (value) settingsOpen = false;
	}

	function setSettingsOpen(value: boolean) {
		settingsOpen = value;
		if (value) hidden = false;
	}

	async function revealCode() {
		await tick();
		const editor = root?.querySelector('.code-editor');
		const sidebar = editor?.closest('.sidebar-body');
		const header = editor?.closest('.control-accordion-panel')?.previousElementSibling;
		if (!sidebar || !header || sidebar.scrollHeight <= sidebar.clientHeight) return;
		sidebar.scrollTop += header.getBoundingClientRect().top - sidebar.getBoundingClientRect().top;
	}

	function syncFullscreen() {
		const next = !!root && document.fullscreenElement === root;
		if (fullscreen && !next) {
			const shown = [quickFullscreenButton, fullscreenButton].find((button) =>
				button?.checkVisibility()
			);
			shown?.focus({ preventScroll: true });
		}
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

{#snippet quickBar()}
	<QuickBar
		label="{heroLabel} quick settings"
		view={shownView}
		{setView}
		resetView={camera.reset}
		{fullscreen}
		{supported}
		toggleFullscreen={() => void toggleFullscreen()}
		bind:fullscreenButton={quickFullscreenButton}
		bind:settingsOpen={() => settingsOpen, setSettingsOpen}
		actions={quick}
		{portalTo}
		onPanelOpen={() => !fullscreen && root?.scrollIntoView({ block: 'start' })}
	/>
{/snippet}

<section
	class="demo-shell chapter-hero"
	aria-label={heroLabel}
	data-quick={quick ? '' : undefined}
	data-settings-open={settingsOpen || undefined}
	data-code-open={snapshot?.codeOpen}
	data-docked={(snapshot?.codeOpen && !hidden) || undefined}
	data-module-preset={modulePreset || undefined}
	data-setup-ms={timing?.setupMs.toFixed(2)}
	data-draw-ms={timing?.drawMs.toFixed(2)}
	data-encode-ms={timing?.encodeMs.toFixed(2)}
	data-generation-ms={telemetry?.generationMs?.toFixed(2)}
	data-projection-ms={telemetry?.projectionMs?.toFixed(2)}
	data-triangles={timing?.triangles ?? telemetry?.triangles}
	bind:this={root}
>
	<div class="demo-stage" aria-busy={snapshot?.pending}>
		{@render stage(portalTo, quick ? quickBar : undefined)}
	</div>
	<Sidebar
		label="{heroLabel} controls"
		collapsed={hidden}
		bind:open={() => writeOpenSections(open, !!snapshot?.codeOpen), setOpen}
	>
		{#snippet actions()}
			<span class="sidebar-title label">{heroLabel}</span>
			<IconButton
				icon={hidden ? 'panel-open' : 'panel-close'}
				label={hidden ? 'Show controls' : 'Hide controls'}
				onclick={() => setHidden(!hidden)}
			/>
			{#if supported}
				<IconButton
					bind:ref={fullscreenButton}
					icon={fullscreen ? 'minimize' : 'maximize'}
					label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
					onclick={() => void toggleFullscreen()}
				/>
			{/if}
		{/snippet}
		{#snippet lead()}
			<div class="cluster sidebar-row quick-bar-twin">
				<ToggleGroup label="View" items={viewItems} bind:value={() => shownView, setView} />
				<IconButton
					icon="locate-fixed"
					label="Reset view"
					disabled={!camera.reset}
					onclick={() => camera.reset?.()}
				/>
			</div>
			{@render primary?.(portalTo)}
			{#if session && snapshot && presetPicker}
				<PresetControl
					items={presets}
					value={snapshot.preset.id}
					select={(id: string) => session.selectPreset(id)}
					reset={() => session.reset()}
					modified={snapshot.modified}
					canReset={snapshot.canReset}
					{portalTo}
				/>
			{/if}
		{/snippet}
		{@render sections?.(portalTo)}
		{#if session && snapshot}
			{#each groups as group (group.id)}
				<SidebarSection value={groupSection(group.id)} label={group.label}>
					<InspectorControls {group} {portalTo} />
				</SidebarSection>
			{/each}
			<SidebarSection value={codeSection} label="Code">
				{#if snapshot.codeOpen}
					<CodeEditor
						{modulePreset}
						onReady={modulePreset ? revealCode : undefined}
						source={snapshot.source}
						diagnostics={snapshot.diagnostics}
						onChange={(source: string) => session.editSource(source)}
					/>
				{/if}
			</SidebarSection>
		{/if}
	</Sidebar>
	{#if fullscreenFailed}
		<p class="small" role="status">Could not change fullscreen mode.</p>
	{/if}
	{#if snapshot && !snapshot.codeOpen && snapshot.diagnostics.length}
		<p class="small demo-diagnostic" role="status">{snapshot.diagnostics[0].message}</p>
	{/if}
</section>
