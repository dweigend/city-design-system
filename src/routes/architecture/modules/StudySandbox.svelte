<script lang="ts">
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { readHouseSeed } from '$lib/world/architecture-studies';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { InspectorControls, TextInput, type InspectorControl } from '$lib/ui/inspector';
	import { defaults } from '../../../config/module-study';
	import { structuralSystems } from '$lib/world/architecture-structure';
	import { createClickTracker } from '../../click-tracker';
	import {
		readAddressGroup,
		readBodyGroup,
		readFrameGroup,
		latticeItems,
		suggestionTools
	} from './study-controls';
	import { StudyModel } from './study-model.svelte';
	import { onMount } from 'svelte';
	import { providePartPreview } from '../../_inspector/part-preview';
	import { readStudyPreview } from './study-preview';
	import StudyTransformSlider from './StudyTransformSlider.svelte';

	import type { Snippet } from 'svelte';
	import StudyGraphPanel from './StudyGraphPanel.svelte';
	import type { StudySandboxView } from './study-view.svelte';

	const { children }: { children: Snippet<[StudySandboxView]> } = $props();

	const items = (values: readonly string[], labels: Record<string, string>) =>
		values.map((value) => ({ value, label: labels[value] }));
	const systemItems = items(structuralSystems.ids, { frame: 'Frame', stack: 'Stack' });
	const toolItems = items(['module', 'connection'], { module: 'Module', connection: 'Connect' });
	const click = createClickTracker(defaults.clickSlopPx);
	const parameterChoices = { lattice: latticeItems, system: systemItems };
	const study = new StudyModel();
	const preview = providePartPreview();
	let shownPreview:
		| {
				ids: readonly string[];
				identity: ReturnType<typeof readStudyPreview>;
				parameter: string;
				from: number;
				to: number;
				dragging: boolean;
		  }
		| undefined;
	let mounted = false;
	let usesSandbox = false;
	let closeStudy: (() => void) | undefined;
	onMount(() => {
		mounted = true;
		if (usesSandbox) closeStudy = study.start();
		return () => closeStudy?.();
	});
	let seed = $state('');
	let tool = $state('module');
	let guide = $state(false);
	// On a phone the graph and the settings sheet share the space under the view, one at a time.
	let panel = $state<'graph' | 'settings'>();
	let graphPanel = $state.raw<Promise<typeof import('./GraphPanel.svelte')>>();
	const graphLabel = $derived(panel === 'graph' ? 'Hide graph' : 'Show graph');

	const bodyGroup = $derived(readBodyGroup(study));
	const frameGroup = $derived(readFrameGroup(study));
	function readIssue(operation: string) {
		return study.diagnostics.find(({ nodeId }) =>
			study.doc.nodes.some(({ id, op }) => op === operation && nodeId === `op:${id}`)
		);
	}
	const bodyIssue = $derived(readIssue('body-placement'));
	const frameIssue = $derived(readIssue('body-frame'));
	const bearingIssue = $derived(readIssue('bear'));
	const executionIssue = $derived(
		study.diagnostics.find(({ code }) => code === 'study-execution' || code === 'study-worker')
	);
	const addressGroup = $derived(readAddressGroup(study, guide, (value) => (guide = value)));

	// The plan input node shows the sidebar settings that shape the plan.
	const inputControls: Record<string, InspectorControl[]> = $derived({
		plan: addressGroup.controls.filter(({ id }) => id === 'planGrid' || id === 'subdivision')
	});

	function readTool() {
		return tool === 'connection' ? 'connection' : 'module';
	}
	$effect(() => study.setView({ guide, tool: readTool() }));

	function previewTransform(parameter: string, from: number, to: number) {
		const target = study.preview;
		if (!target || !preview.set) return;
		const matrix = readStudyPreview(target, parameter, from, to);
		shownPreview = {
			ids: target.ids,
			identity: readStudyPreview(target, parameter, from, from),
			parameter,
			from,
			to,
			dragging: true
		};
		for (const id of target.ids) preview.set(id, matrix);
	}

	function clearPreview() {
		if (!shownPreview) return;
		for (const id of shownPreview.ids) preview.set?.(id, shownPreview.identity);
		shownPreview = undefined;
	}

	function endPreview() {
		if (!shownPreview) return;
		shownPreview = { ...shownPreview, dragging: false };
		if (!study.pending) clearPreview();
	}

	function reapplyPreview() {
		if (!shownPreview?.dragging || !study.preview || !preview.set) return;
		const { parameter, to } = shownPreview;
		const from =
			[...bodyGroup.controls, ...frameGroup.controls].find(
				({ parameterId }) => parameterId === parameter
			)?.value ?? shownPreview.from;
		const matrix = readStudyPreview(study.preview, parameter, from, to);
		shownPreview = {
			...shownPreview,
			from,
			ids: study.preview.ids,
			identity: readStudyPreview(study.preview, parameter, from, from)
		};
		for (const id of study.preview.ids) preview.set(id, matrix);
	}
	preview.onAfterShow = reapplyPreview;

	$effect.pre(() => {
		void study.settled;
		const pending = study.pending;
		if (shownPreview && !shownPreview.dragging && !pending) clearPreview();
	});

	function setSeed(value: string) {
		seed = value;
	}

	function submitSeed(event: SubmitEvent) {
		event.preventDefault();
		if (seed.trim()) study.generateHouse(seed);
	}

	function randomize() {
		const word = new Uint32Array(1);
		const previous = readHouseSeed(seed);
		do crypto.getRandomValues(word);
		while (word[0] === previous || word[0] === study.appliedSeed);
		seed = String(word[0]);
		study.generateHouse(seed);
	}

	function toggleGraph() {
		panel = panel === 'graph' ? undefined : 'graph';
		if (panel !== 'graph' || graphPanel) return;
		graphPanel = import('./GraphPanel.svelte').catch((error: unknown) => {
			graphPanel = undefined;
			throw error;
		});
	}

	function pick({ event, ray, displayed }: GroundPointer) {
		if (shownPreview && event.type === 'pointerdown') return;
		if (!click.read(event) || shownPreview || !ray) return;
		study.pick(ray, readTool(), displayed);
	}
</script>

{#snippet graph(portalTo: HTMLElement | undefined)}
	{#if panel === 'graph'}
		<StudyGraphPanel {study} {portalTo} {graphPanel} {inputControls} choices={parameterChoices} />
	{/if}
{/snippet}

{#snippet quick()}
	<IconButton icon="workflow" label="Graph" expanded={panel === 'graph'} onclick={toggleGraph} />
{/snippet}
{#snippet primary()}
	<form class="module-seed-controls" onsubmit={submitSeed}>
		<TextInput name="seed" label="Seed" value={seed} onInput={setSeed} />
		<Button label="Random house" onclick={randomize} />
	</form>
	{#if executionIssue}
		<p class="small" role="status">{executionIssue.message}</p>
	{/if}
	<div class="cluster sidebar-row">
		<ToggleGroup label="Tool" items={toolItems} bind:value={tool} />
		<ToggleGroup
			label="Structure"
			items={systemItems}
			bind:value={() => study.system, (value: string) => study.setSystem(value)}
		/>
		{#if bearingIssue}
			<p class="small" role="status">{bearingIssue.message}</p>
		{/if}
	</div>
	<div class="cluster sidebar-row">
		<!-- Suggested passages show only while connecting, so the switch lives with that tool (#296). -->
		{#if suggestionTools.includes(tool)}
			<Switch
				label="Suggestions"
				bind:checked={
					() => study.suggestions, (value: boolean) => study.setParameter('suggestions', value)
				}
			/>
		{/if}
		<Button label="Reset" onclick={() => study.reset()} />
		<span class="quick-bar-twin">
			<IconButton icon="workflow" label={graphLabel} onclick={toggleGraph} />
		</span>
	</div>
{/snippet}
{#snippet sections(portalTo: HTMLElement | undefined)}
	{#if study.bodyId}
		<SidebarSection value={bodyGroup.id} label={`Body · ${study.bodyId}`}>
			<div class="inspector-controls">
				{#each bodyGroup.controls as control (control.id)}
					<StudyTransformSlider
						{control}
						settled={study.settled}
						pending={study.pending}
						onPreviewEnd={endPreview}
						onPreview={(value: number) =>
							previewTransform(control.parameterId, control.value, value)}
					/>
				{/each}
			</div>
			{#if bodyIssue}
				<p class="small" role="status">{bodyIssue.message}</p>
			{/if}
		</SidebarSection>
		<SidebarSection value={frameGroup.id} label={`Frame · ${study.bodyId}`}>
			<div class="inspector-controls">
				{#each frameGroup.controls as control (control.id)}
					<StudyTransformSlider
						{control}
						settled={study.settled}
						pending={study.pending}
						onPreviewEnd={endPreview}
						onPreview={(value: number) =>
							previewTransform(control.parameterId, control.value, value)}
					/>
				{/each}
			</div>
			{#if frameIssue}
				<p class="small" role="status">{frameIssue.message}</p>
			{/if}
		</SidebarSection>
	{/if}
	{#if study.ready}
		<SidebarSection value={addressGroup.id} label={addressGroup.label}>
			<InspectorControls group={addressGroup} {portalTo} />
		</SidebarSection>
	{/if}
{/snippet}
{@render children({
	get drawables() {
		usesSandbox = true;
		if (mounted && !closeStudy) closeStudy = study.start();
		return study.drawables;
	},
	get fit() {
		return study.fit;
	},
	onGroundPointer: pick,
	get settingsOpen() {
		return panel === 'settings';
	},
	setSettingsOpen: (open) => (panel = open ? 'settings' : undefined),
	get graphOpen() {
		return panel === 'graph';
	},
	graph,
	quick,
	primary,
	sections
})}
