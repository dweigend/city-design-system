<script lang="ts">
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import type { GraphDoc } from '$lib/core/dataflow';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { InspectorControls, type InspectorControl, type InspectorGroup } from '$lib/ui/inspector';
	import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
	import { structuralSystems } from '$lib/world/architecture-structure';
	import { latticeChoices, planGridChoices } from '$lib/world/architecture-site';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { createClickTracker } from '../../click-tracker';
	import { clickConnection, clickModule } from './interaction';
	import { pickStudy } from './pick';
	import { projectStudy, readStudy } from './projection';
	import GraphPanel from './GraphPanel.svelte';
	import { INPUT_PREFIX } from './study-editor';
	import { parameterOps } from './study-graph';
	import { ModuleStudy, studyInputs, subdivisions } from './study-model.svelte';

	const items = (values: readonly string[], labels: Record<string, string>) =>
		values.map((value) => ({ value, label: labels[value] }));
	const choiceLabel = (id: string) => id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
	const gridItems = planGridChoices.map(({ id }) => ({ value: id, label: choiceLabel(id) }));
	const subdivisionItems = subdivisions.map((id) => ({ value: id, label: choiceLabel(id) }));
	const latticeItems = latticeChoices.map((id) => ({ value: id, label: choiceLabel(id) }));
	const systemItems = items(structuralSystems.ids, { frame: 'Frame', stack: 'Stack' });
	const toolItems = items(['module', 'connection'], { module: 'Module', connection: 'Connect' });
	const fit = {
		bearing: defaults.cameraBearingRad,
		elevation: defaults.cameraElevationRad,
		fill: defaults.fitFill
	};
	const click = createClickTracker(defaults.clickSlopPx);
	// Graph nodes that show each shared control: the plan input node or the owning operation.
	const owners = {
		planGrid: `${INPUT_PREFIX}plan`,
		subdivision: `${INPUT_PREFIX}plan`,
		...parameterOps
	};
	const study = new ModuleStudy();

	let tool = $state('module');
	let guide = $state(false);
	let view = $state<View>('iso');
	let graphOpen = $state(false);

	const addressGroup: InspectorGroup = $derived({
		id: 'grid',
		label: 'Address space',
		controls: [
			{
				id: 'planGrid',
				label: 'Plan grid',
				kind: 'choice',
				default: defaultPlanGrid,
				value: study.grid,
				options: gridItems,
				onChange: (value: string | number) => study.setGrid(value)
			},
			...(study.canSubdivide
				? [
						{
							id: 'subdivision',
							label: 'Subdivision',
							kind: 'choice' as const,
							default: 'none',
							value: study.subdivision,
							options: subdivisionItems,
							onChange: (value: string | number) => study.setSubdivision(value)
						}
					]
				: []),
			{
				id: 'lattice',
				label: 'Lattice',
				kind: 'choice',
				default: defaultLattice,
				value: study.lattice,
				options: latticeItems,
				onChange: (value: string | number) => study.setLattice(value)
			},
			{
				id: 'guide',
				label: 'Grid guide',
				kind: 'boolean',
				default: false,
				value: guide,
				onChange: (value: boolean) => {
					guide = value;
				}
			}
		]
	});

	const graphControls: InspectorControl[] = $derived([
		...addressGroup.controls.filter(({ id }) => id !== 'guide'),
		{
			id: 'suggestions',
			label: 'Suggestions',
			kind: 'boolean',
			default: true,
			value: study.suggestions,
			onChange: (value: boolean) => study.setParameter('suggestions', value)
		},
		{
			id: 'system',
			label: 'Structure',
			kind: 'choice',
			default: structuralSystems.ids[0],
			value: study.system,
			options: systemItems,
			onChange: (value: string | number) => study.setSystem(value)
		}
	]);

	const studyView = $derived({
		system: study.system,
		suggestions: study.suggestions,
		guide,
		selected: study.current.selected,
		picked: study.current.picked,
		rejected: study.current.rejected
	});
	const drawables = $derived(projectStudy(study.site, study.current.state, studyView, study.run));

	function pick({ event, ray }: GroundPointer) {
		if (!click.read(event) || !ray) return;
		const { site, current, run } = study;
		const { bodies, growth } = readStudy(site, current.state, studyView, run);
		const hit = pickStudy(ray, bodies, tool === 'module' ? growth : [], tool === 'connection');
		study.setSession(
			tool === 'module' ? clickModule(site, current, hit) : clickConnection(site, current, hit)
		);
	}
</script>

<svelte:head>
	<title>Modules · City Design System</title>
</svelte:head>

<DemoShell heroLabel="Module study" bind:view openSections={['grid']}>
	{#snippet stage()}
		<div class="module-graph-split" data-graph-open={graphOpen || undefined}>
			<StageViewer
				{drawables}
				{view}
				display="normal"
				{fit}
				dragSlopPx={defaults.clickSlopPx}
				onGroundPointer={pick}
				label="Module bodies, their connections and the structure that carries them"
			/>
			{#if graphOpen}
				<GraphPanel
					doc={study.doc}
					canonical={study.canonicalDoc}
					inputs={studyInputs}
					diagnostics={study.diagnostics}
					controls={graphControls}
					{owners}
					onDoc={(next: GraphDoc) => (study.doc = next)}
				/>
			{/if}
		</div>
	{/snippet}
	{#snippet primary()}
		<div class="cluster sidebar-row">
			<ToggleGroup label="Tool" items={toolItems} bind:value={tool} />
			<ToggleGroup
				label="Structure"
				items={systemItems}
				bind:value={() => study.system, (value: string) => study.setSystem(value)}
			/>
		</div>
		<div class="cluster sidebar-row">
			<Switch
				label="Suggestions"
				bind:checked={
					() => study.suggestions, (value: boolean) => study.setParameter('suggestions', value)
				}
			/>
			<Button label="Reset" onclick={() => study.reset()} />
			<IconButton
				icon="workflow"
				label={graphOpen ? 'Hide graph' : 'Show graph'}
				onclick={() => (graphOpen = !graphOpen)}
			/>
		</div>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value={addressGroup.id} label={addressGroup.label}>
			<InspectorControls group={addressGroup} {portalTo} />
		</SidebarSection>
	{/snippet}
</DemoShell>
