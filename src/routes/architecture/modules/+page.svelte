<script lang="ts">
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { readHouseSeed } from '$lib/world/architecture-studies';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import type { GraphDoc } from '$lib/core/dataflow';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { InspectorControls, TextInput, type InspectorControl } from '$lib/ui/inspector';
	import { defaults } from '../../../config/module-study';
	import { structuralSystems } from '$lib/world/architecture-structure';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { createClickTracker } from '../../click-tracker';
	import { clickConnection, clickModule } from './interaction';
	import { pickStudy } from './pick';
	import { projectStudy } from './projection';
	import { readStudyFit, readStudyFocus } from './study-camera';
	import type { Bounds3 } from '$lib/core/geometry';
	import {
		readAddressGroup,
		readBodyGroup,
		readFrameGroup,
		latticeItems,
		suggestionTools
	} from './study-controls';
	import { ModuleStudy, studyInputs } from './study-model.svelte';
	import { page } from '$app/state';
	import { readStudySpecimen } from './specimens';
	import SpecimenStudy from './specimens/SpecimenStudy.svelte';
	import { readLab } from './lab';
	import LabStudy from './lab/LabStudy.svelte';
	import FrameStudy from './FrameStudy.svelte';
	import { frameStudyRules } from './frame-study';
	import SinkStudy from './SinkStudy.svelte';
	import { sinkRanges } from './sink-study';
	import { spanReach } from '$lib/domain/module-connection';
	import SpanStudy from './SpanStudy.svelte';
	import { spanModes } from './span-study';
	import ShellStudy from './ShellStudy.svelte';
	import { shellCores } from './shell-study';
	import { bodyFrameRanges, bodyPierceDefaults, bodyShellRanges } from '$lib/domain/module-body';
	import PierceStudy from './PierceStudy.svelte';
	import { pierceCores, pierceSelections } from './pierce-study';

	const shellStudy = $derived(page.url.searchParams.get('shell'));
	const shellFacets = $derived.by(() => {
		const facets = measureParam(page.url.searchParams.get('facets'), bodyShellRanges.facets);
		return Number.isInteger(facets) ? facets : undefined;
	});
	const shellParams = $derived({
		offsetM: measureParam(page.url.searchParams.get('offset'), bodyShellRanges.offsetM),
		facets: shellFacets,
		rimM: measureParam(page.url.searchParams.get('rim'), bodyShellRanges.rimM),
		yawDeg: measureParam(page.url.searchParams.get('yaw'), bodyFrameRanges.yawDeg),
		yawMax: page.url.searchParams.get('yaw') === 'max' ? true : undefined,
		core: shellCores.find((core) => core === page.url.searchParams.get('core')),
		guest: page.url.searchParams.get('guest') === 'true' ? true : undefined
	});

	const pierceStudy = $derived(page.url.searchParams.get('pierce'));
	const pierceParams = $derived({
		core: pierceCores.find((core) => core === page.url.searchParams.get('core')),
		selection: pierceSelections.find((value) => value === page.url.searchParams.get('selection')),
		protrusion: measureParam(
			page.url.searchParams.get('protrusion'),
			bodyPierceDefaults.protrusion
		),
		facets: shellFacets,
		marked: page.url.searchParams.get('marked')?.split(',').filter(Boolean)
	});

	const spanStudy = $derived(page.url.searchParams.get('span'));
	const spanParams = $derived({
		mode: spanModes.find((mode) => mode === page.url.searchParams.get('mode')),
		maxSpanM: measureParam(page.url.searchParams.get('reach'), spanReach),
		blocked: page.url.searchParams.get('blocked') === 'true'
	});

	const sinkStudy = $derived(page.url.searchParams.get('sink'));
	function measureParam(value: string | null, range: { min: number; max: number }) {
		if (!value?.trim()) return undefined;
		const metres = Number(value);
		return Number.isFinite(metres) && metres >= range.min && metres <= range.max
			? metres
			: undefined;
	}
	const sinkParams = $derived({
		depthM: measureParam(page.url.searchParams.get('depth'), sinkRanges.depthM),
		clearanceM: measureParam(page.url.searchParams.get('joint'), sinkRanges.clearanceM),
		twoHosts: page.url.searchParams.get('hosts') === 'two' ? true : undefined
	});

	const frameRule = $derived(
		frameStudyRules.find((rule) => rule === page.url.searchParams.get('frames'))
	);
	const frameSeed = $derived(readHouseSeed(page.url.searchParams.get('seed') ?? ''));

	const items = (values: readonly string[], labels: Record<string, string>) =>
		values.map((value) => ({ value, label: labels[value] }));
	const systemItems = items(structuralSystems.ids, { frame: 'Frame', stack: 'Stack' });
	const toolItems = items(['module', 'connection'], { module: 'Module', connection: 'Connect' });
	const click = createClickTracker(defaults.clickSlopPx);
	const parameterChoices = { lattice: latticeItems, system: systemItems };
	const study = new ModuleStudy();
	// A fixed test-house example replaces the open study when the address names one (#205).
	const specimen = $derived(readStudySpecimen(page.url.searchParams.get('specimen')));
	// Route-local evolution lab for test houses (#186).
	const lab = $derived(readLab(page.url.searchParams.get('lab')));

	let seed = $state('');
	let tool = $state('module');
	let guide = $state(false);
	let view = $state<View>('iso');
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

	const studyView = $derived({
		system: study.system,
		suggestions: study.suggestions,
		generated: study.parameters.steps > 0,
		connecting: tool === 'connection',
		guide,
		envelope: true,
		// Only a body the reader picked or edited shows as selected; the default target stays calm.
		selected: study.markedBodyId,
		picked: study.current.picked,
		rejected: study.current.rejected
	});
	const drawables = $derived(
		projectStudy(study.site, study.current.state, studyView, study.run, study.geometry)
	);
	// The camera frames what is drawn: with the grid guide on, the plinth spans the whole plot.
	// An unchanged extent keeps the same focus object, so an edit keeps the reader's orbit.
	let focus: Bounds3 | undefined;
	function holdFocus(next: Bounds3 | undefined) {
		if (JSON.stringify(next) !== JSON.stringify(focus)) focus = next;
		return focus;
	}
	const fit = $derived(
		readStudyFit(holdFocus(readStudyFocus(study.site, study.geometry, guide, true)))
	);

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

<svelte:head>
	<title>Modules · City Design System</title>
	<script id="stage-gpu-startup">
		document.currentScript.stageAdapter = navigator.gpu?.requestAdapter().catch(() => undefined);
	</script>
</svelte:head>

{#snippet graphStatus(message: string)}
	<div class="module-graph-panel">
		<section class="graph-editor" aria-label="Architecture pipeline">
			<p class="graph-editor-status small" role="status">{message}</p>
		</section>
		<p class="small module-graph-status" role="status"></p>
	</div>
{/snippet}

{#if lab}
	{#key lab.id}
		<LabStudy scene={lab} />
	{/key}
{:else if shellStudy === 'study' || shellStudy === 'tile'}
	{#key page.url.search}
		<ShellStudy seed={frameSeed} params={shellParams} tile={shellStudy === 'tile'} />
	{/key}
{:else if pierceStudy === 'study' || pierceStudy === 'tile'}
	{#key page.url.search}
		<PierceStudy seed={frameSeed} params={pierceParams} tile={pierceStudy === 'tile'} />
	{/key}
{:else if spanStudy === 'study' || spanStudy === 'tile'}
	{#key page.url.search}
		<SpanStudy seed={frameSeed} params={spanParams} tile={spanStudy === 'tile'} />
	{/key}
{:else if sinkStudy === 'study' || sinkStudy === 'tile'}
	{#key page.url.search}
		<SinkStudy seed={frameSeed} params={sinkParams} tile={sinkStudy === 'tile'} />
	{/key}
{:else if frameRule}
	<FrameStudy seed={frameSeed} rule={frameRule} />
{:else if specimen}
	{#key specimen.id}
		<SpecimenStudy {specimen} />
	{/key}
{:else}
	<DemoShell
		heroLabel="Module study"
		bind:view
		bind:settingsOpen={
			() => panel === 'settings', (open) => (panel = open ? 'settings' : undefined)
		}
		openSections={['grid', 'body']}
	>
		{#snippet stage(portalTo, quickBar)}
			<div class="module-graph-split" data-graph-open={panel === 'graph' || undefined}>
				<StageViewer
					{drawables}
					{view}
					display="normal"
					{fit}
					flushOnShow
					dragSlopPx={defaults.clickSlopPx}
					onGroundPointer={pick}
					label="Module bodies, their connections and the structure that carries them"
				/>
				{@render quickBar?.()}
				{#if panel === 'graph' && graphPanel}
					{#await graphPanel}
						{@render graphStatus('Loading graph…')}
					{:then { default: GraphPanel }}
						<GraphPanel
							doc={study.effectiveDoc}
							canonical={study.canonicalDoc}
							inputs={studyInputs}
							diagnostics={study.diagnostics}
							results={study.graphNodes}
							{inputControls}
							choices={parameterChoices}
							storeyCap={study.storeyCap}
							validate={(next: GraphDoc) => study.isValid(next)}
							{portalTo}
							onDoc={(next: GraphDoc) => (study.doc = next)}
						/>
					{:catch}
						{@render graphStatus('Could not load the graph editor.')}
					{/await}
				{:else if panel === 'graph'}
					{@render graphStatus('Could not load the graph editor.')}
				{/if}
			</div>
		{/snippet}
		{#snippet quick()}
			<IconButton
				icon="workflow"
				label="Graph"
				expanded={panel === 'graph'}
				onclick={toggleGraph}
			/>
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
		{#snippet sections(portalTo)}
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
	</DemoShell>
{/if}
