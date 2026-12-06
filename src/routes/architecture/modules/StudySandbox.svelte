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
	import { clickConnection, clickModule } from './interaction';
	import { pickStudy } from './pick';
	import { projectStudy } from './projection';
	import { readAddressFitElevation, readStudyFit, readStudyFocus } from './study-camera';
	import type { Bounds3 } from '$lib/core/geometry';
	import {
		readAddressGroup,
		readBodyGroup,
		readFrameGroup,
		latticeItems,
		suggestionTools
	} from './study-controls';
	import { ModuleStudy } from './study-model.svelte';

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
	const study = new ModuleStudy();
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
	const addressGroup = $derived(readAddressGroup(study, guide, (value) => (guide = value)));

	// The plan input node shows the sidebar settings that shape the plan.
	const inputControls: Record<string, InspectorControl[]> = $derived({
		plan: addressGroup.controls.filter(({ id }) => id === 'planGrid' || id === 'subdivision')
	});

	const generated = $derived(study.parameters.steps > 0);
	const picked = $derived(study.current.picked);
	const rejected = $derived(study.current.rejected);
	const studyView = $derived({
		system: study.system,
		generated,
		connecting: tool === 'connection',
		guide,
		envelope: true,
		// Only a body the reader picked or edited shows as selected; the default target stays calm.
		selected: study.markedBodyId,
		picked,
		rejected
	});
	const drawables = $derived(
		study.run ? projectStudy(study.site, study.run, studyView, study.geometry) : []
	);
	// The camera frames what is drawn: with the grid guide on, the plinth spans the whole plot.
	// An unchanged extent keeps the same focus object, so an edit keeps the reader's orbit.
	let focus: Bounds3 | undefined;
	function holdFocus(next: Bounds3 | undefined) {
		if (JSON.stringify(next) !== JSON.stringify(focus)) focus = next;
		return focus;
	}
	const fit = $derived.by(() => {
		const frame = holdFocus(readStudyFocus(study.site, study.geometry, guide, true));
		return readStudyFit(frame, readAddressFitElevation(frame, study.geometry, guide));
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

	function pick({ event, ray }: GroundPointer) {
		if (!click.read(event) || !ray) return;
		const {
			site,
			current,
			geometry: { bodies, growth }
		} = study;
		const hit = pickStudy(ray, bodies, tool === 'module' ? growth : [], tool === 'connection');
		study.setSession(
			tool === 'module' ? clickModule(site, current, hit) : clickConnection(site, current, hit)
		);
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
			<InspectorControls group={bodyGroup} {portalTo} />
			{#if bodyIssue}
				<p class="small" role="status">{bodyIssue.message}</p>
			{/if}
		</SidebarSection>
		<SidebarSection value={frameGroup.id} label={`Frame · ${study.bodyId}`}>
			<InspectorControls group={frameGroup} {portalTo} />
			{#if frameIssue}
				<p class="small" role="status">{frameIssue.message}</p>
			{/if}
		</SidebarSection>
	{/if}
	<SidebarSection value={addressGroup.id} label={addressGroup.label}>
		<InspectorControls group={addressGroup} {portalTo} />
	</SidebarSection>
{/snippet}
{@render children({
	get drawables() {
		return drawables;
	},
	get fit() {
		return fit;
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
