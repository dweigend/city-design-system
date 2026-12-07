<script lang="ts">
	import { untrack } from 'svelte';
	import type { GraphDoc } from '$lib/core/dataflow';
	import type { View } from '$lib/scene/stage';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { externalStairFigures } from '$lib/world/architecture-graph';
	import { defaults } from '../../../../config/module-study';
	import DemoShell from '../../../_inspector/DemoShell.svelte';
	import StageViewer from '../../../StageViewer.svelte';
	import { studyInputs } from '../study-model.svelte';
	import { latticeItems } from '../study-controls';
	import { SpecimenStudy } from './specimen-study.svelte';
	import { specimenFixedParameters, type StudySpecimen } from './specimen';

	let { specimen }: { specimen: StudySpecimen } = $props();

	const figureLabels = { straight: 'Straight', zigzag: 'Zigzag' };
	const figureItems = externalStairFigures.map((value) => ({ value, label: figureLabels[value] }));
	const choices = { lattice: latticeItems, system: [] };
	// The page keys this component by specimen, so one study lives as long as its specimen.
	const study = new SpecimenStudy(untrack(() => specimen));

	let view = $state<View>('iso');
	let panel = $state<'graph' | 'settings'>();
	let graphPanel = $state.raw<Promise<typeof import('../GraphPanel.svelte')>>();

	function toggleGraph() {
		panel = panel === 'graph' ? undefined : 'graph';
		if (panel !== 'graph' || graphPanel) return;
		graphPanel = import('../GraphPanel.svelte').catch((error: unknown) => {
			graphPanel = undefined;
			throw error;
		});
	}
</script>

<DemoShell
	heroLabel={`Specimen ${specimen.id} · ${specimen.title}`}
	bind:view
	bind:settingsOpen={() => panel === 'settings', (open) => (panel = open ? 'settings' : undefined)}
>
	{#snippet stage(portalTo, quickBar)}
		<div class="module-graph-split" data-graph-open={panel === 'graph' || undefined}>
			<StageViewer
				drawables={study.drawables}
				{view}
				display="normal"
				fit={study.fit}
				flushOnShow
				dragSlopPx={defaults.clickSlopPx}
				label={`Test house ${specimen.id}: ${specimen.title}`}
			/>
			{@render quickBar?.()}
			{#if panel !== 'graph' && study.diagnostics[0]}
				<p class="small demo-diagnostic" role="status">{study.diagnostics[0].message}</p>
			{/if}
			{#if panel === 'graph' && graphPanel}
				{#await graphPanel then { default: GraphPanel }}
					<GraphPanel
						doc={study.doc}
						canonical={study.canonicalDoc}
						inputs={studyInputs}
						diagnostics={study.diagnostics}
						inputControls={{}}
						{choices}
						fixed={specimenFixedParameters}
						validate={(next: GraphDoc) => study.isValid(next)}
						{portalTo}
						onDoc={(next: GraphDoc) => (study.doc = next)}
					/>
				{/await}
			{/if}
		</div>
	{/snippet}
	{#snippet quick()}
		<IconButton icon="workflow" label="Graph" expanded={panel === 'graph'} onclick={toggleGraph} />
	{/snippet}
	{#snippet primary()}
		{#if study.hasStairControls}
			<div class="cluster sidebar-row">
				<ToggleGroup
					label="Stair"
					items={figureItems}
					bind:value={() => study.figure, (value: string) => study.setStair('figure', value)}
				/>
			</div>
		{/if}
		{#if study.hasReachControl}
			<div class="cluster sidebar-row">
				<Switch
					label="Shorter cantilever"
					bind:checked={() => study.compact, (value: boolean) => study.setReach(value)}
				/>
			</div>
		{/if}
		<div class="cluster sidebar-row">
			{#if study.hasStairControls}
				<Switch
					label="Plinth"
					bind:checked={() => study.plinth, (value: boolean) => study.setStair('plinth', value)}
				/>
				<Switch
					label="Rail"
					bind:checked={() => study.rail, (value: boolean) => study.setStair('rail', value)}
				/>
			{/if}
			<Button label="Reset" onclick={() => study.reset()} />
			<span class="quick-bar-twin">
				<IconButton
					icon="workflow"
					label="Graph"
					expanded={panel === 'graph'}
					onclick={toggleGraph}
				/>
			</span>
		</div>
	{/snippet}
</DemoShell>
