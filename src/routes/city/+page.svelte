<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { SvelteMap, SvelteURLSearchParams } from 'svelte/reactivity';
	import { cityPlanVariants } from '$lib/world/city-site';
	import type { Drawable } from '$lib/scene/surface';
	import { createTimedParts } from '../_inspector/timed-parts';
	import { createStagePlayback } from '../_inspector/stage-playback.svelte';
	import {
		cityFocusPreset,
		cityGrowthFrameShare,
		cityStudyInputs,
		cityHeightScaleStoreys,
		cityPresentation,
		readCityStudyLayers,
		type FocusChoice
	} from '$lib/scene/city-volume-projection';
	import { Button } from '$lib/ui/button';
	import { IconButton } from '$lib/ui/icon-button';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { ScaleLegend } from '$lib/ui/scale-legend';
	import { Select } from '$lib/ui/select';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { ToggleGroup } from '$lib/ui/toggle-group';
	import ChapterExplainers from '../_explainers/ChapterExplainers.svelte';
	import { useChapterDemo } from '../_inspector/chapter-demo.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { readInspectorGroups, groupSection } from '../_inspector/gui-adapter';
	import ChapterHeader from '../ChapterHeader.svelte';
	import PrincipleNotes from '../PrincipleNotes.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { chapterAt } from '../chapters';
	import { readCityFit, readCityStepFocus, readCitySubject } from './city';
	import { cityNumber, createCityDemo } from './demo';
	import { explainers } from './explainers';
	import CityReference from './CityReference.svelte';
	import { cityProfiles, cityProfileDefault } from './parameter-reference';
	import type { CityGrowthInput, GrowthFrame, GrowthReply } from './growth-wire';
	import type { PageData } from './$types';
	let { data }: { data: PageData } = $props();
	const chapter = chapterAt('/city');
	const { choices: focusChoices } = cityFocusPreset;
	const layout = 'Plan and focus';
	const settlement = 'Settlement';
	const terrain = 'Terrain and profile';
	const citySections = [layout, settlement, terrain];
	const planLabel = 'City plan showing pedestrian lanes, bridges and holdings';
	const query = $derived(page.url.searchParams);
	const readDemo = useChapterDemo(
		createCityDemo,
		(): Parameters<typeof createCityDemo> => [query, data.presets, exitGrowthOnEdit],
		resetGrowth
	);
	const demo = $derived(readDemo());
	const session = $derived(demo.session);
	const step = $derived(demo.readStep());
	const snapshot = $derived(session.snapshot);
	const frame = $derived(snapshot.frame);
	const stageMetadata = $derived(frame.stage);
	const city = $derived(stageMetadata?.city);
	let profile = $derived<string>(query.get('profile') === 'true' ? 'true' : cityProfileDefault);
	let focus = $derived<FocusChoice | undefined>(
		focusChoices.find((value) => value === query.get('focus'))
	);
	let stepControls = $state<HTMLDivElement>();
	const shipped = $derived(snapshot.source === snapshot.preset.source);
	const taper = $derived(Number((shipped ? snapshot.input.taper : frame.input.taper) ?? 0));
	let activeGrowthInput = $state.raw<CityGrowthInput>();
	const growthActive = $derived(activeGrowthInput !== undefined);
	let growthFailed = $state(false);
	let stageUnavailable = $state(false);
	let stageOpened = $state(false);
	let grown = $state.raw<readonly Drawable[]>();
	let worker: Worker | undefined;
	let frames: GrowthFrame[] = [];
	const playback = createStagePlayback(0.12);
	const shown = $derived(playback.snapshot.length ? frames[playback.snapshot.index] : undefined);
	let growthControls = $state<HTMLDivElement>();
	function stopWorker() {
		worker?.terminate();
		worker = undefined;
	}
	function resetGrowth(input?: CityGrowthInput) {
		stopWorker();
		playback.reset(input !== undefined);
		activeGrowthInput = input;
		growthFailed = false;
		frames = [];
		if (!input) grown = undefined;
	}
	function readGrowthInput(): CityGrowthInput {
		const { input } = snapshot;
		const grid = cityPlanVariants.find((variant) => variant === input.grid);
		const numbers = ['seed', 'city', 'sinuosity', 'relief', 'runoff'] as const;
		const values: Partial<Record<(typeof numbers)[number], number>> = {};
		for (const key of numbers) if (typeof input[key] === 'number') values[key] = input[key];
		return { ...values, grid };
	}
	function startGrowth(input: CityGrowthInput) {
		resetGrowth(input);
		const timeline = createTimedParts();
		const parts: Drawable[] = [];
		function fail() {
			playback.pause();
			growthFailed = true;
			stopWorker();
		}
		try {
			const active = new Worker(new URL('./growth.worker.ts', import.meta.url), { type: 'module' });
			worker = active;
			const failActive = () => {
				if (worker === active) fail();
			};
			active.onerror = active.onmessageerror = failActive;
			active.onmessage = ({ data }: MessageEvent<GrowthReply>) => {
				if (worker !== active) return;
				if (data.kind === 'error') return fail();
				for (const part of data.parts) parts.push(part);
				for (const frame of data.frames) frames.push(frame);
				if (data.changes.length) {
					timeline.append(data.changes, (index) => parts[index]);
					grown = timeline.drawables.slice();
				}
				playback.setAvailable(frames.length, data.done);
				if (data.done) stopWorker();
			};
			active.postMessage(input);
		} catch {
			fail();
		}
	}
	function restartGrowth() {
		if (activeGrowthInput) startGrowth(activeGrowthInput);
	}
	function toggleGrowth() {
		if (growthFailed) restartGrowth();
		else if (!growthActive || playback.snapshot.ended) startGrowth(readGrowthInput());
		else if (playback.snapshot.playing) playback.pause();
		else playback.play();
	}
	async function runExample() {
		startGrowth({});
		await tick();
		if (growthControls) growthControls.querySelector('button')?.focus();
		else window.scrollTo({ top: 0 });
	}
	async function exitGrowth() {
		resetGrowth();
		await tick();
		growthControls?.querySelector('button')?.focus({ preventScroll: true });
	}
	function selectStep(value: string) {
		resetGrowth();
		demo.selectStep(value);
	}
	const growthLabel = $derived.by(() => {
		if (growthFailed) return 'Retry growth';
		if (playback.snapshot.playing) return 'Pause';
		return growthActive && !playback.snapshot.ended ? 'Resume' : 'Grow city';
	});
	const center = $derived([cityNumber(query, 'x') ?? 0, cityNumber(query, 'y') ?? 0] as const);
	const width = $derived(cityNumber(query, 'width'));
	const growthFit = $derived(
		activeGrowthInput &&
			readCityFit(
				activeGrowthInput.relief ?? cityStudyInputs.relief.default,
				undefined,
				width ?? (activeGrowthInput.city ?? cityStudyInputs.city.default) * cityGrowthFrameShare,
				center
			)
	);

	$effect(() => {
		if (stageMetadata || grown) stageOpened = true;
	});
	function exitGrowthOnEdit() {
		if (growthActive) resetGrowth();
	}
	function drawSeed() {
		const next = demo.rerollSeed();
		if (next === undefined) return;
		const params = new SvelteURLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/city?${params}`), { shallow: true, reset: false, replace: true });
	}
	function reset() {
		resetGrowth();
		stepControls?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
		demo.reset();
	}
	const parameterSections = $derived.by(() => {
		// Keep the chapter's sections when an edited preset removes their parameter fields.
		const sections = new SvelteMap<string, InspectorGroup>(
			citySections.map((id) => [id, { id, label: id, controls: [] }])
		);
		const groups = readInspectorGroups(demo.gui, { showUnits: false, showFormattedValues: false });
		for (const group of groups) sections.set(group.id, group);
		return [...sections.values()];
	});
	const openSections = $derived([
		'Growth',
		...parameterSections
			.filter(
				({ id }, index) => id === layout || id === settlement || index === citySections.length
			)
			.map(({ id }) => groupSection(id))
	]);
	const layers = $derived(city && readCityStudyLayers(city, frame.drawables));
	const focusState = $derived(
		readCityStepFocus(
			step,
			city?.shares ?? { center: 0, block: 0, detached: 0 },
			layers?.terrain ?? [],
			focus
		)
	);
	const presentation = $derived(
		layers &&
			cityPresentation({
				...layers,
				focus: focusState.active,
				trueScale: profile === 'true',
				taper
			})
	);
	const fit = $derived.by(() => {
		const { fit, points } = stageMetadata ?? {};
		if (!city) return fit;
		const subject = readCitySubject(snapshot.view, city.relief, points ?? []);
		return { ...readCityFit(city.relief, subject, width, center), ...fit };
	});
	function selectFocus(value: string) {
		exitGrowthOnEdit();
		focus = focusChoices.find((choice) => choice === value);
	}
	function selectProfile(value: string) {
		exitGrowthOnEdit();
		profile = value === 'true' ? 'true' : cityProfileDefault;
	}
	const stageLabel = $derived.by(() => {
		if (grown) return shown ? `City growth in ${shown.year}` : 'City growth preview';
		return focusState.active === 'parcels' ? planLabel : (stageMetadata?.label ?? planLabel);
	});
	const stageProps = $derived({
		drawables: grown ?? frame.drawables,
		year: shown?.eventCount,
		view: snapshot.view,
		display: grown ? ('normal' as const) : (stageMetadata?.display ?? 'normal'),
		label: stageLabel,
		fit: grown ? growthFit || undefined : fit,
		presentation: grown ? undefined : presentation,
		frameWork: playback.work
	});
	function pauseUnavailable() {
		stageUnavailable = true;
		playback.pause();
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />
<DemoShell
	heroLabel="City plan, districts and lattice"
	{session}
	groups={[]}
	timing={frame.timing}
	modulePreset
	presetPicker={false}
	{openSections}
>
	{#snippet primary()}
		<div class="city-steps" bind:this={stepControls}>
			<ToggleGroup label="City steps" items={demo.steps} bind:value={() => step, selectStep} />
		</div>
		{#if snapshot.codeOpen && snapshot.canReset}
			<IconButton label="Reset to preset" icon="reset" size="s" onclick={reset} />
		{/if}
	{/snippet}
	{#snippet stage()}
		{#if stageOpened}
			<StageViewer {...stageProps} landscape onUnavailable={pauseUnavailable} />
		{:else}
			<div class="frame" aria-hidden="true"></div>
		{/if}
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="Growth" label="Growth">
			<div class="cluster" bind:this={growthControls}>
				<Button
					label={growthLabel}
					variant="primary"
					disabled={stageUnavailable}
					onclick={toggleGrowth}
				/>
				{#if growthActive}
					<Button label="Restart" onclick={restartGrowth} />
					<Button label="Show study" onclick={exitGrowth} />
				{/if}
			</div>
			{#if growthActive}
				<p class="small" role="status" aria-live={playback.snapshot.playing ? 'off' : 'polite'}>
					{#if growthFailed}
						Growth could not finish. Retry to start a new run.
					{:else if shown}
						{shown.year} · {shown.holdings} holdings · {shown.eventCount} events{playback.snapshot
							.ended
							? ' · Complete'
							: ''}
					{:else}
						Surveying the valley…
					{/if}
				</p>
			{/if}
		</SidebarSection>
		{#each parameterSections as group (group.id)}
			<SidebarSection value={groupSection(group.id)} label={group.label}>
				{#if group.controls.length || group.actions?.length}
					<InspectorControls {group} {portalTo} />
				{/if}
				{#if group.id === layout}
					<Select
						label="Focus"
						items={focusState.items}
						{portalTo}
						bind:value={() => focusState.active, selectFocus}
					/>
				{:else if group.id === settlement && typeof snapshot.input.seed === 'number'}
					<Button label="New city" onclick={drawSeed} />
				{:else if group.id === terrain && step !== '01'}
					<ToggleGroup
						label="Profile"
						showLabel
						items={cityProfiles}
						bind:value={() => profile, selectProfile}
					/>
				{/if}
			</SidebarSection>
		{/each}
	{/snippet}
</DemoShell>

{#if !growthActive && step !== '01' && focusState.analysis === 'height'}
	<div class="chapter-notes">
		<ScaleLegend
			label="Column height in storeys"
			values={['0', String(cityHeightScaleStoreys / 2), String(cityHeightScaleStoreys)]}
			unit="storeys"
		/>
	</div>
{/if}

<ChapterExplainers {...explainers} />

<CityReference onRun={runExample} disabled={stageUnavailable} />

<PrincipleNotes
	title="Planned tunnels and renewal"
	ids={['CITY-4', 'GROW-2', 'GROW-6', 'GROW-7', 'GROW-8']}
	reasonIds={['GROW-2']}
/>
