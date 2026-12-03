<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { resolveInput } from '$lib/core/params';
	import { Random } from '$lib/core/random';
	import {
		cityFocusPreset,
		cityHeightScaleStoreys,
		cityPresentation,
		type FocusChoice
	} from '$lib/scene/city-volume-projection';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import { InspectorControls } from '$lib/ui/inspector';
	import { ScaleLegend } from '$lib/ui/scale-legend';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import ChapterExplainers from '../_explainers/ChapterExplainers.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import type { DemoTiming } from '../_inspector/demo-wire';
	import { readGroups } from '../_inspector/groups';
	import type { Input } from '../_inspector/types';
	import ChapterHeader from '../ChapterHeader.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { chapterAt } from '../chapters';
	import { readCityFit, readCityStepFocus, readCitySubject } from './city';
	import { cityNumber, createCityDemo } from './demo';
	import { explainers } from './explainers';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const chapter = chapterAt('/city');
	const { choices: focusChoices } = cityFocusPreset;
	const profiles = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'true', label: 'True scale' }
	];
	const layout = 'Plan and focus';
	const settlement = 'Settlement';
	const terrain = 'Terrain and profile';
	const planLabel = 'City plan showing pedestrian lanes, bridges and holdings';
	const query = $derived(page.url.searchParams);
	const demo = $derived(createCityDemo(query, data.presets));
	const session = $derived(demo.session);
	const step = $derived(demo.readStep());
	const snapshot = $derived(session.snapshot);
	const frame = $derived(snapshot.frame);
	const stageMetadata = $derived(frame.stage);
	const city = $derived(stageMetadata?.city);
	const timing = $derived((frame as { timing?: DemoTiming }).timing);
	let profile = $derived(query.get('profile') === 'true' ? 'true' : 'auto');
	let focus = $derived<FocusChoice | undefined>(
		focusChoices.find((value) => value === query.get('focus'))
	);
	let stepControls = $state<HTMLDivElement>();
	let taperEdit = $state.raw<{ session: typeof session; value: number }>();
	const taperOverride = $derived.by(() => {
		const field = snapshot.inputs.taper;
		if (taperEdit?.session !== session || !field || (field.kind && field.kind !== 'number')) return;
		return resolveInput({ taper: field }, { taper: taperEdit.value }).taper;
	});
	const taper = $derived(taperOverride ?? Number(frame.input.taper ?? 0));

	$effect(() => {
		const current = demo;
		untrack(() => current.session.start());
		return () => current.close();
	});

	function setValue(key: string, value: Input[string]) {
		if (key === 'taper' && typeof value === 'number') taperEdit = { session, value };
		else session.setInput({ ...snapshot.input, [key]: value });
	}

	function drawSeed() {
		const { seed } = snapshot.input;
		if (typeof seed !== 'number') return;
		const next = Math.floor(Random.create({ seed }).derive('new-city').number() * 2 ** 32);
		setValue('seed', next);
		const params = new URLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/city?${params}`), { shallow: true, reset: false, replace: true });
	}

	function reset() {
		stepControls?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
		taperEdit = undefined;
		demo.reset();
	}

	const groups = $derived(
		readGroups(
			snapshot.inputs,
			{ ...snapshot.input, ...(taperOverride === undefined ? {} : { taper: taperOverride }) },
			setValue,
			['seed', 'city', ...(step === '01' ? ['storeys', 'complexity'] : [])]
		).map((group) => ({
			...group,
			controls: group.controls.map((control) =>
				control.kind === 'number' ? { ...control, unit: '' } : control
			)
		}))
	);
	const layoutControls = $derived(groups.find(({ id }) => id === layout));
	const settlementControls = $derived(groups.find(({ id }) => id === settlement));
	const terrainControls = $derived(groups.find(({ id }) => id === terrain));
	const extraControls = $derived(
		groups.filter(({ id }) => ![layout, settlement, terrain].includes(id))
	);

	const layers = $derived.by(() => {
		if (!city) return;
		const { groundCount, envelopeCount, memberCount } = city;
		const { drawables } = frame;
		const memberStart = groundCount + envelopeCount;
		const connectionStart = memberStart + memberCount;
		return {
			terrain: drawables.slice(0, groundCount),
			envelope: drawables
				.slice(groundCount, memberStart)
				.flatMap(({ cityBody, ...part }) => (cityBody ? [{ ...part, ...cityBody }] : [])),
			members: drawables.slice(memberStart, connectionStart),
			connections: drawables.slice(connectionStart)
		};
	});
	const focusState = $derived(
		readCityStepFocus(
			step,
			city?.shares ?? { center: 0, block: 0, detached: 0 },
			layers?.terrain ?? [],
			focus
		)
	);
	const presentation = $derived(
		city &&
			layers &&
			cityPresentation({
				...layers,
				...city,
				focus: focusState.active,
				trueScale: profile === 'true',
				taper
			})
	);
	const points = $derived(stageMetadata?.points);
	const relief = $derived(city?.relief);
	const stageFit = $derived(stageMetadata?.fit);
	const view = $derived(snapshot.view);
	const fit = $derived.by(() => {
		if (relief === undefined) return stageFit;
		const subject = readCitySubject(view, relief, points ?? []);
		return {
			...readCityFit(relief, subject, cityNumber(query, 'width'), [
				cityNumber(query, 'x') ?? 0,
				cityNumber(query, 'y') ?? 0
			]),
			...stageFit
		};
	});
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />
<DemoShell
	heroLabel="City plan, districts and lattice"
	{session}
	groups={extraControls}
	{timing}
	modulePreset
	presetPicker={false}
	openSections={[layout, settlement]}
>
	{#snippet primary()}
		<div class="city-steps" bind:this={stepControls}>
			<ToggleGroup label="City steps" items={demo.steps} bind:value={() => step, demo.selectStep} />
		</div>
		{#if snapshot.codeOpen && (snapshot.canReset || taperOverride !== undefined)}
			<IconButton label="Reset to preset" icon="reset" size="s" onclick={reset} />
		{/if}
	{/snippet}
	{#snippet stage()}
		{#if stageMetadata}
			<StageViewer
				drawables={frame.drawables}
				view={snapshot.view}
				display={stageMetadata.display}
				label={focusState.active === 'parcels' ? planLabel : stageMetadata.label}
				landscape={stageMetadata.landscape ?? true}
				{fit}
				{presentation}
			/>
		{:else}
			<div class="frame" aria-hidden="true"></div>
		{/if}
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value={layout} label={layout}>
			{#if layoutControls}<InspectorControls group={layoutControls} {portalTo} />{/if}
			<Select
				label="Focus"
				items={focusState.items}
				{portalTo}
				bind:value={
					() => focusState.active,
					(value) => (focus = focusChoices.find((choice) => choice === value))
				}
			/>
		</SidebarSection>
		<SidebarSection value={settlement} label={settlement}>
			{#if settlementControls}<InspectorControls group={settlementControls} {portalTo} />{/if}
			{#if typeof snapshot.input.seed === 'number'}
				<Button label="New city" onclick={drawSeed} />
			{/if}
		</SidebarSection>
		<SidebarSection value={terrain} label={terrain}>
			{#if terrainControls}<InspectorControls group={terrainControls} {portalTo} />{/if}
			{#if step !== '01'}
				<ToggleGroup label="Profile" showLabel items={profiles} bind:value={profile} />
			{/if}
		</SidebarSection>
	{/snippet}
</DemoShell>

{#if step !== '01' && focusState.analysis === 'height'}
	<div class="chapter-notes">
		<ScaleLegend
			label="Column height in storeys"
			values={['0', String(cityHeightScaleStoreys / 2), String(cityHeightScaleStoreys)]}
			unit="storeys"
		/>
	</div>
{/if}

<ChapterExplainers {...explainers} />
