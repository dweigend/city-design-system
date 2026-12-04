<script lang="ts">
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { Button } from '$lib/ui/button';
	import { Switch } from '$lib/ui/switch';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import {
		defaults,
		latticeChoices,
		planGridChoices,
		systemChoices
	} from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { createClickTracker } from '../../click-tracker';
	import { createExample } from './example';
	import { clickConnection, clickModule, type StudySession } from './interaction';
	import { pickStudy } from './pick';
	import { projectStudy, readStudy } from './projection';
	import { createSite, type LatticeChoice, type PlanGrid } from './site';

	const items = (values: readonly string[], labels: Record<string, string>) =>
		values.map((value) => ({ value, label: labels[value] }));
	const gridItems = items(planGridChoices, {
		'frontage-strip': 'Strips',
		'corner-quad': 'Corner quads'
	});
	const latticeItems = items(latticeChoices, { box: 'Box', antiprism: 'Antiprism' });
	const systemItems = items(systemChoices, { frame: 'Frame', stack: 'Stack' });
	const toolItems = items(['module', 'connection'], { module: 'Module', connection: 'Connect' });
	const fit = {
		bearing: defaults.cameraBearingRad,
		elevation: defaults.cameraElevationRad,
		fill: defaults.fitFill
	};
	const click = createClickTracker(defaults.clickSlopPx);

	let grid = $state<PlanGrid>(planGridChoices[0]);
	let lattice = $state<LatticeChoice>(latticeChoices[0]);
	let system = $state<string>(systemChoices[0]);
	let tool = $state('module');
	let suggestions = $state(true);
	let guide = $state(false);
	let view = $state<View>('iso');
	const site = $derived(createSite(grid, lattice));
	let session = $state<StudySession>({
		state: createExample(createSite(planGridChoices[0], latticeChoices[0]))
	});

	function setGrid(value: string) {
		const next = planGridChoices.find((choice) => choice === value);
		if (!next || next === grid) return;
		grid = next;
		session = { state: createExample(site) };
	}

	function setLattice(value: string) {
		const next = latticeChoices.find((choice) => choice === value);
		if (!next || next === lattice) return;
		lattice = next;
		session = { state: createExample(site) };
	}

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
		const hit = pickStudy(ray, bodies, tool === 'module' ? growth : []);
		session =
			tool === 'module' ? clickModule(site, session, hit) : clickConnection(site, session, hit);
	}
</script>

<svelte:head>
	<title>Modules · City Design System</title>
</svelte:head>

<DemoShell heroLabel="Module study" bind:view openSections={['modules']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			{fit}
			dragSlopPx={defaults.clickSlopPx}
			onGroundPointer={pick}
			label="Two parcels with module bodies, their connections and the structure that carries them"
		/>
	{/snippet}
	{#snippet sections()}
		<SidebarSection value="modules" label="Modules">
			<ToggleGroup label="Plan grid" showLabel items={gridItems} bind:value={() => grid, setGrid} />
			<ToggleGroup
				label="Lattice"
				showLabel
				items={latticeItems}
				bind:value={() => lattice, setLattice}
			/>
			<ToggleGroup label="Structure" showLabel items={systemItems} bind:value={system} />
			<ToggleGroup label="Tool" showLabel items={toolItems} bind:value={tool} />
			<Switch label="Suggestions" bind:checked={suggestions} />
			<Switch label="Grid guide" bind:checked={guide} />
			<Button label="Reset" onclick={() => (session = { state: createExample(site) })} />
		</SidebarSection>
	{/snippet}
</DemoShell>
