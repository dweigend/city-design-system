<script lang="ts">
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { Button } from '$lib/ui/button';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
	import { structuralSystems } from '$lib/world/architecture-structure';
	import {
		latticeChoices,
		parcelSubdivisionChoices,
		planGridChoices,
		type ParcelSubdivision
	} from '$lib/world/architecture-site';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { createClickTracker } from '../../click-tracker';
	import { createExample } from './example';
	import { clickConnection, clickModule, type StudySession } from './interaction';
	import { pickStudy } from './pick';
	import { projectStudy, readStudy } from './projection';
	import { createSite } from './study-site';

	const items = (values: readonly string[], labels: Record<string, string>) =>
		values.map((value) => ({ value, label: labels[value] }));
	const choiceLabel = (id: string) => id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
	const gridItems = planGridChoices.map(({ id }) => ({ value: id, label: choiceLabel(id) }));
	const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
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
	const initialSite = createSite(defaultPlanGrid, defaultLattice);

	let grid = $state<string>(defaultPlanGrid);
	let subdivision = $state<ParcelSubdivision | 'none'>('none');
	let lattice = $state<(typeof latticeChoices)[number]>(defaultLattice);
	let system = $state<string>(structuralSystems.ids[0]);
	let tool = $state('module');
	let suggestions = $state(true);
	let guide = $state(false);
	let view = $state<View>('iso');
	const canSubdivide = $derived(
		planGridChoices.some(({ id, kind }) => id === grid && kind === 'carrier')
	);
	const site = $derived(
		grid === defaultPlanGrid && lattice === defaultLattice
			? initialSite
			: createSite(
					grid,
					lattice,
					undefined,
					canSubdivide && subdivision !== 'none' ? subdivision : undefined
				)
	);
	let session = $state<StudySession>({ state: createExample(initialSite) });

	function setGrid(value: string | number) {
		const next = planGridChoices.find((choice) => choice.id === value)?.id;
		if (!next || next === grid) return;
		grid = next;
		session = { state: createExample(site) };
	}

	function setSubdivision(value: string | number) {
		const next = subdivisions.find((choice) => choice === value);
		if (!next || next === subdivision) return;
		subdivision = next;
		session = { state: createExample(site) };
	}

	function setLattice(value: string | number) {
		const next = latticeChoices.find((choice) => choice === value);
		if (!next || next === lattice) return;
		lattice = next;
		session = { state: createExample(site) };
	}

	const addressGroup: InspectorGroup = $derived({
		id: 'grid',
		label: 'Address space',
		controls: [
			{
				id: 'planGrid',
				label: 'Plan grid',
				kind: 'choice',
				default: defaultPlanGrid,
				value: grid,
				options: gridItems,
				onChange: setGrid
			},
			...(canSubdivide
				? [
						{
							id: 'subdivision',
							label: 'Subdivision',
							kind: 'choice' as const,
							default: 'none',
							value: subdivision,
							options: subdivisionItems,
							onChange: setSubdivision
						}
					]
				: []),
			{
				id: 'lattice',
				label: 'Lattice',
				kind: 'choice',
				default: defaultLattice,
				value: lattice,
				options: latticeItems,
				onChange: setLattice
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

	const studyView = $derived({
		system,
		suggestions,
		guide,
		selected: session.selected,
		picked: session.picked,
		rejected: session.rejected
	});
	const drawables = $derived(projectStudy(site, session.state, studyView));

	function pick({ event, ray }: GroundPointer) {
		if (!click.read(event) || !ray) return;
		const { bodies, growth } = readStudy(site, session.state, studyView);
		const hit = pickStudy(ray, bodies, tool === 'module' ? growth : [], tool === 'connection');
		session =
			tool === 'module' ? clickModule(site, session, hit) : clickConnection(site, session, hit);
	}
</script>

<svelte:head>
	<title>Modules · City Design System</title>
</svelte:head>

<DemoShell heroLabel="Module study" bind:view openSections={['grid']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			{fit}
			dragSlopPx={defaults.clickSlopPx}
			onGroundPointer={pick}
			label="Module bodies, their connections and the structure that carries them"
		/>
	{/snippet}
	{#snippet primary()}
		<div class="cluster sidebar-row">
			<ToggleGroup label="Tool" items={toolItems} bind:value={tool} />
			<ToggleGroup label="Structure" items={systemItems} bind:value={system} />
		</div>
		<div class="cluster sidebar-row">
			<Switch label="Suggestions" bind:checked={suggestions} />
			<Button label="Reset" onclick={() => (session = { state: createExample(site) })} />
		</div>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value={addressGroup.id} label={addressGroup.label}>
			<InspectorControls group={addressGroup} {portalTo} />
		</SidebarSection>
	{/snippet}
</DemoShell>
