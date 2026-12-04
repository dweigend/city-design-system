<script lang="ts">
	import { browser } from '$app/env';
	import { defaults } from '../../config/blocks-board';
	import {
		familyNames,
		modelTones,
		surfaceLevels,
		type Family,
		type ModelTone,
		type SurfaceLevel
	} from '$lib/domain/material';
	import type { View } from '$lib/scene/stage';
	import type { GroundPointer } from '$lib/scene/stage-view';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { Slider } from '$lib/ui/slider';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import StageViewer from '../StageViewer.svelte';
	import ModuleCatalogue from './ModuleCatalogue.svelte';
	import { chapterAt } from '../chapters';
	import type { ModuleRow } from '../../../scripts/module-catalogue';
	import {
		buildDistrict,
		presentDistrict,
		readPickTargets,
		readSlotElement,
		type DistrictPart
	} from './district';
	import { elementLabels, type ElementId } from './grid';
	import {
		familyLabels,
		isTinted,
		matchPreset,
		presets,
		readPreset,
		readSlotMaterial,
		setSlotMaterial,
		slotIds,
		slotLabels,
		type SlotId,
		type SlotMaterials
	} from './materials';
	import { createClickTracker } from '../click-tracker';
	import { pickNearest } from './pick';

	let { data }: { data: { catalogue: ModuleRow[] } } = $props();
	const chapter = chapterAt('/blocks');
	const [scaleMin, scaleMax] = defaults.districtPatternScale;

	let view = $state<View>('iso');
	let mode = $state<'district' | 'single'>('district');
	let materials = $state<SlotMaterials>(readPreset(presets[0].id));
	let selected = $state<SlotId>('facade');
	let element = $state<ElementId>('hall');
	let level = $state<SurfaceLevel>('near');
	let patternScale = $state(1);
	let moduleScale = $state(1);
	let status = $state('');
	const click = createClickTracker(defaults.districtClickSlopPx);

	const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
	const modeItems = [
		{ value: 'district', label: 'City cut-out' },
		{ value: 'single', label: 'Single view' }
	];
	const presetItems = [
		...presets.map(({ id, label }) => ({ value: id, label })),
		{ value: 'custom', label: 'Custom', disabled: true }
	];
	const slotItems = slotIds.map((id) => ({ value: id, label: slotLabels[id] }));
	const familyItems = familyNames.map((id) => ({ value: id, label: familyLabels[id] }));
	const toneItems = modelTones.map((id) => ({ value: id, label: capitalize(id) }));
	const levelItems = surfaceLevels.map((id) => ({ value: id, label: capitalize(id) }));

	// The static page carries the controls; the cut-out is built in the browser.
	const parts = $derived<readonly DistrictPart[]>(
		browser ? buildDistrict(materials, { level, moduleScale }) : []
	);
	const drawables = $derived(
		presentDistrict(parts, selected, mode === 'single' ? element : undefined)
	);
	const targets = $derived(readPickTargets(parts, mode === 'single' ? element : undefined));
	const current = $derived(materials[selected]);
	const fit = $derived({
		fill: mode === 'district' ? defaults.districtFitFill : defaults.singleFitFill,
		bearing: defaults.districtFitBearingRad,
		elevation: defaults.districtFitElevationRad
	});
	const label = $derived(
		mode === 'district'
			? `City cut-out on a ${defaults.districtCellM} m grid with five houses, streets, plazas, lawns, a grove and a basin. Selected surface: ${slotLabels[selected]}.`
			: `${elementLabels[element]} alone. Selected surface: ${slotLabels[selected]}.`
	);

	function selectSlot(slot: SlotId) {
		selected = slot;
		element = readSlotElement(parts, slot, element) ?? element;
		status = '';
	}

	function setFamily(family: Family) {
		materials = setSlotMaterial(materials, selected, readSlotMaterial(family, current.tone));
	}

	function setTone(tone: ModelTone) {
		materials = setSlotMaterial(materials, selected, readSlotMaterial(current.family, tone));
	}

	function pick({ event, ray }: GroundPointer) {
		if (!click.read(event)) return;
		const hit = ray && pickNearest(ray, targets);
		if (!hit?.slot) {
			status = 'No surface here.';
			return;
		}
		selected = hit.slot;
		element = hit.element;
		status = `Picked ${slotLabels[hit.slot]} on ${elementLabels[hit.element]}.`;
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} lead={chapter.lead} />

<DemoShell heroLabel="Material experiment" bind:view openSections={['surface']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{fit}
			{view}
			display="normal"
			{label}
			dragSlopPx={defaults.districtClickSlopPx}
			onGroundPointer={pick}
		/>
	{/snippet}
	{#snippet primary(portalTo)}
		<ToggleGroup label="Mode" items={modeItems} bind:value={mode} />
		<Select
			label="Preset"
			items={presetItems}
			{portalTo}
			bind:value={
				() => matchPreset(materials) ?? 'custom',
				(id: string) => {
					if (id !== 'custom') materials = readPreset(id);
				}
			}
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="surface" label="Selected surface">
			<p class="small">Click a surface in the view, or choose it here.</p>
			<Select
				label="Surface"
				items={slotItems}
				{portalTo}
				bind:value={() => selected, (slot) => selectSlot(slot as SlotId)}
			/>
			<Select
				label="Material"
				items={familyItems}
				{portalTo}
				bind:value={() => current.family, (family) => setFamily(family as Family)}
			/>
			{#if isTinted(current.family)}
				<Select
					label="Tone"
					items={toneItems}
					{portalTo}
					bind:value={() => current.tone ?? 'white', (tone) => setTone(tone as ModelTone)}
				/>
			{/if}
			<p class="small" role="status">{status}</p>
		</SidebarSection>
		<SidebarSection value="finish" label="Finish">
			<Select
				label="Detail"
				items={levelItems}
				{portalTo}
				bind:value={() => level, (next) => (level = next as SurfaceLevel)}
			/>
			<Slider
				label="Pattern scale"
				min={scaleMin}
				max={scaleMax}
				step={0.25}
				bind:value={patternScale}
				onCommit={(value: number) => (moduleScale = value)}
			/>
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<section class="stack" aria-labelledby="cut-out">
		<h2 id="cut-out">One block at 1:1</h2>
		<p>
			Five houses, two streets, a court, lawns, a grove and a basin stand on whole cells of a {defaults.districtCellM}
			m grid. Every surface names a role slot and carries no colour (MAT-1); the sidebar paints each slot
			with a family of the model workshop and a tone of the one palette (COLOR-1).
			<code translate="no">domain/material</code>
			lays the pattern of each family on the walls and roofs, and the windows cut through it.
		</p>
	</section>

	<PrincipleNotes title="Planned block section" ids={['COLOR-9', 'COLOR-10']} />

	<ModuleCatalogue rows={data.catalogue} />
</div>
