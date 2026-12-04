<script lang="ts">
	import { resolve } from '$app/paths';
	import { SidebarSection } from '$lib/ui/sidebar';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { parcelShapes } from '$lib/scene/architecture-projection';
	import { Button } from '$lib/ui/button';
	import { Select } from '$lib/ui/select';
	import { Slider } from '$lib/ui/slider';
	import { defaults, parcelChoices, settings } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { createClickTracker } from '../../click-tracker';
	import { pickBay } from './pick';
	import { projectModuleStudy } from './projection';
	import { readSketchOccupancy } from './sketch';
	import { createModuleGrid, fitOccupancy, toggleModule } from './study';

	const shapes = parcelChoices.map((value) => ({ value, label: parcelShapes[value].label }));
	const storeyBounds = settings.frameStoreys.bounds;
	const fit = {
		bearing: defaults.cameraBearingRad,
		elevation: defaults.cameraElevationRad,
		fill: defaults.fitFill
	};
	const click = createClickTracker(defaults.clickSlopPx);

	type Shape = (typeof parcelChoices)[number];
	const sketchOn = (shape: Shape, storeys: number) =>
		readSketchOccupancy(createModuleGrid(parcelShapes[shape].parcel, storeys));

	let shape = $state<Shape>(parcelChoices[0]);
	let storeys = $state<number>(defaults.frameStoreys);
	let dragStoreys = $derived(storeys);
	let view = $state<View>('iso');
	const parcel = $derived(parcelShapes[shape].parcel);
	const grid = $derived(createModuleGrid(parcel, storeys));
	let occupied = $state<ReadonlySet<string>>(sketchOn(parcelChoices[0], defaults.frameStoreys));

	function setShape(value: string) {
		const next = parcelChoices.find((choice) => choice === value);
		if (!next || next === shape) return;
		shape = next;
		occupied = readSketchOccupancy(grid);
	}

	function setStoreys(value: number) {
		storeys = value;
		occupied = fitOccupancy(grid, occupied);
	}
	const drawables = $derived(projectModuleStudy(grid, parcel, occupied));

	function pick({ event, ray }: GroundPointer) {
		if (!click.read(event) || !ray) return;
		const bay = pickBay(grid, occupied, ray);
		if (bay) occupied = toggleModule(grid, occupied, bay);
	}
</script>

<svelte:head>
	<title>Modules · City Design System</title>
</svelte:head>

<ChapterHeader title="Modules" />

<DemoShell heroLabel="Modular house study" bind:view openSections={['modules']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			{fit}
			dragSlopPx={defaults.clickSlopPx}
			onGroundPointer={pick}
			label="One parcel with a frame, plug-in modules and their connectors"
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="modules" label="Parcel">
			<Select
				label="Parcel"
				{portalTo}
				items={shapes}
				bind:value={() => shape, (value: string) => setShape(value)}
			/>
			<Slider
				label="Storeys"
				min={storeyBounds.min}
				max={storeyBounds.max}
				step={1}
				bind:value={dragStoreys}
				onCommit={setStoreys}
			/>
			<Button label="Reset" onclick={() => (occupied = readSketchOccupancy(grid))} />
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes">
	<a class="small" href={resolve('/architecture')}>Architecture</a>
</div>
