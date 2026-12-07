<script lang="ts">
	import type { DemoTiming } from './demo-wire';
	import { tick, type Snippet } from 'svelte';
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
	import { codeSection, groupSection, readOpenSections, writeOpenSections } from './gui-adapter';
	import type { DemoSession } from './session.svelte';

	type Telemetry = { generationMs?: number; projectionMs?: number; triangles?: number };
	type SessionProps =
		| { session: DemoSession; groups: readonly InspectorGroup[] }
		| { session?: never; groups?: never };
	type PortalSnippet = Snippet<[HTMLElement | undefined]>;
	type Props = SessionProps & {
		heroLabel: string;
		stage: Snippet<[HTMLElement | undefined, Snippet | undefined]>;
		view?: View;
		settingsOpen?: boolean;
		quick?: PortalSnippet;
		primary?: PortalSnippet;
		sections?: PortalSnippet;
		openSections?: readonly string[];
		modulePreset?: boolean;
		presetPicker?: boolean;
		timing?: DemoTiming;
		telemetry?: Telemetry;
	};
	let {
		view = $bindable<View>('iso'),
		settingsOpen = $bindable(false),
		...props
	}: Props = $props();
	const session = $derived(props.session);
	const groups = $derived(props.groups ?? []);
	let root = $state<HTMLElement>();
	let fullscreen = $state(false);
	const supported = $derived(!!root?.requestFullscreen && document.fullscreenEnabled);
	let hidden = $state(false);
	let fullscreenButton = $state<HTMLElement | null>(null);
	let quickFullscreenButton = $state<HTMLElement | null>(null);
	let fullscreenFailed = $state(false);
	// Code belongs to the session; chapter defaults apply until the reader opens a section.
	let chosen = $state<string[]>();
	const snapshot = $derived(session?.snapshot);
	const portalTo = $derived(fullscreen ? root : undefined);
	const shownView = $derived(snapshot?.view ?? view);
	const camera = provideCameraReset();
	const resetView = () => camera.reset?.();
	const sectionsOpen = $derived.by(() => {
		const codeOpen = !!snapshot?.codeOpen;
		if (chosen) return writeOpenSections(chosen, codeOpen);
		const explicit = groups.some((group) => group.defaultOpen !== undefined);
		const defaults = groups.filter((group, index) => (explicit ? group.defaultOpen : index === 0));
		const open = [...(props.openSections ?? []), ...defaults.map(({ id }) => groupSection(id))];
		return writeOpenSections(open, codeOpen);
	});
	const controlsLabel = $derived(`${props.heroLabel} controls`);
	const preset = $derived.by(() => {
		if (!snapshot) return;
		const { modified, canReset } = snapshot;
		return { value: snapshot.preset.id, modified, canReset };
	});
	const items = $derived(session?.presets.map(({ id, label }) => ({ value: id, label })) ?? []);
	const select = (id: string) => session?.selectPreset(id);
	const reset = () => session?.reset();
	function setView(value: string) {
		const next: View = value === 'plan' ? 'plan' : 'iso';
		if (session) session.setView(next);
		else view = next;
	}
	function setOpen(next: string[]) {
		const { sections, codeOpen } = readOpenSections(next);
		chosen = sections;
		if (codeOpen !== snapshot?.codeOpen) session?.setCodeOpen(codeOpen);
	}
	function setSettingsOpen(value: boolean) {
		settingsOpen = value;
		if (value) hidden = false;
	}
	function toggleControls() {
		hidden = !hidden;
		if (hidden) setSettingsOpen(false);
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
			const quick = quickFullscreenButton;
			const shown = quick?.checkVisibility() ? quick : fullscreenButton;
			if (shown?.checkVisibility()) shown.focus({ preventScroll: true });
		}
		fullscreen = next;
	}
	async function toggleFullscreen() {
		fullscreenFailed = false;
		try {
			await (fullscreen ? document.exitFullscreen() : root?.requestFullscreen());
		} catch {
			fullscreenFailed = true;
		}
	}
	function exitOnEscape(event: KeyboardEvent) {
		if (!fullscreen || event.key !== 'Escape' || event.defaultPrevented) return;
		event.preventDefault();
		void toggleFullscreen();
	}
</script>

<svelte:document onfullscreenchange={syncFullscreen} onkeydown={exitOnEscape} />

{#snippet quickBar()}
	<QuickBar
		label="{props.heroLabel} quick settings"
		view={shownView}
		{setView}
		resetView={camera.reset}
		{fullscreen}
		{supported}
		toggleFullscreen={() => void toggleFullscreen()}
		bind:fullscreenButton={quickFullscreenButton}
		bind:settingsOpen={() => settingsOpen, setSettingsOpen}
		actions={props.quick}
		{portalTo}
		onPanelOpen={() => !fullscreen && root?.scrollIntoView({ block: 'start' })}
	/>
{/snippet}

<section
	class="demo-shell chapter-hero"
	aria-label={props.heroLabel}
	data-quick={props.quick ? '' : undefined}
	data-settings-open={settingsOpen || undefined}
	data-code-open={snapshot?.codeOpen}
	data-docked={(snapshot?.codeOpen && !hidden) || undefined}
	data-module-preset={props.modulePreset || undefined}
	data-setup-ms={props.timing?.setupMs.toFixed(2)}
	data-draw-ms={props.timing?.drawMs.toFixed(2)}
	data-encode-ms={props.timing?.encodeMs.toFixed(2)}
	data-generation-ms={props.telemetry?.generationMs?.toFixed(2)}
	data-projection-ms={props.telemetry?.projectionMs?.toFixed(2)}
	data-triangles={props.timing?.triangles ?? props.telemetry?.triangles}
	bind:this={root}
>
	<div class="demo-stage" aria-busy={snapshot?.pending}>
		{@render props.stage(portalTo, props.quick ? quickBar : undefined)}
	</div>
	<Sidebar label={controlsLabel} collapsed={hidden} bind:open={() => sectionsOpen, setOpen}>
		{#snippet actions()}
			<span class="sidebar-title label">{props.heroLabel}</span>
			<IconButton
				icon={hidden ? 'panel-open' : 'panel-close'}
				label={hidden ? 'Show controls' : 'Hide controls'}
				onclick={toggleControls}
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
					onclick={resetView}
				/>
			</div>
			{@render props.primary?.(portalTo)}
			{#if preset && props.presetPicker !== false}
				<PresetControl {items} {...preset} {select} {reset} {portalTo} />
			{/if}
		{/snippet}
		{@render props.sections?.(portalTo)}
		{#if session && snapshot}
			{#each groups as group (group.id)}
				<SidebarSection value={groupSection(group.id)} label={group.label}>
					<InspectorControls {group} {portalTo} />
				</SidebarSection>
			{/each}
			<SidebarSection value={codeSection} label="Code">
				{#if snapshot.codeOpen}
					<CodeEditor
						modulePreset={props.modulePreset ?? false}
						onReady={props.modulePreset ? revealCode : undefined}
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
