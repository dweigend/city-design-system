<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { cityPlanVariants } from '$lib/world/city-site';
	import type { Drawable } from '$lib/scene/surface';
	import { createTimedParts } from '../_inspector/timed-parts';
	import { createStagePlayback } from '../_inspector/stage-playback.svelte';
	import { Random } from '$lib/core/random';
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
	let growthRelief = $state<number>(cityStudyInputs.relief.default);
	let growthExtentM = $state<number>(cityStudyInputs.city.default);
	let shown = $state.raw<GrowthFrame>();
	let growthYear = $state<number>();
	let grown = $state.raw<readonly Drawable[]>();
	let worker: Worker | undefined;
	let frames: GrowthFrame[] = [];
	let parts: Drawable[] = [];
	let timeline = createTimedParts();

	function showGrowth(index: number) {
		const next = frames[index];
		if (!next || next === shown) return;
		shown = next;
		growthYear = next.eventCount;
	}

	const playback = createStagePlayback(0.12, showGrowth);

	function stopWorker() {
		worker?.terminate();
		worker = undefined;
	}

	function showStudy() {
		stopWorker();
		playback.reset(false);
		activeGrowthInput = undefined;
		growthFailed = false;
		shown = undefined;
		growthYear = undefined;
		grown = undefined;
		frames = [];
		parts = [];
		timeline = createTimedParts();
	}

	let growthControls = $state<HTMLDivElement>();

	function readGrowthInput(): CityGrowthInput {
		const { seed, grid, city, sinuosity, relief, runoff } = snapshot.input;
		return {
			...(typeof seed === 'number' && { seed }),
			...(typeof grid === 'string' && {
				grid: cityPlanVariants.find((variant) => variant === grid)
			}),
			...(typeof city === 'number' && { city }),
			...(typeof sinuosity === 'number' && { sinuosity }),
			...(typeof relief === 'number' && { relief }),
			...(typeof runoff === 'number' && { runoff })
		};
	}

	function startGrowth(input: CityGrowthInput) {
		stopWorker();
		playback.reset(true);
		activeGrowthInput = input;
		growthFailed = false;
		shown = undefined;
		frames = [];
		parts = [];
		timeline = createTimedParts();
		try {
			const active = new Worker(new URL('./growth.worker.ts', import.meta.url), { type: 'module' });
			worker = active;
			const fail = () => {
				if (worker !== active) return;
				playback.pause();
				growthFailed = true;
				stopWorker();
			};
			active.onmessage = ({ data }: MessageEvent<GrowthReply>) => {
				if (worker !== active) return;
				if (data.kind === 'error') return fail();
				for (const part of data.parts) parts.push(part);
				for (const frame of data.frames) frames.push(frame);
				if (data.changes.length) {
					timeline.append(data.changes, (index) => parts[index]);
					grown = timeline.drawables.slice();
				}
				if (!shown) {
					growthRelief = input.relief ?? cityStudyInputs.relief.default;
					growthExtentM = input.city ?? cityStudyInputs.city.default;
					showGrowth(0);
				}
				playback.setAvailable(frames.length, data.done);
				if (data.done) stopWorker();
			};
			active.onerror = fail;
			active.onmessageerror = fail;
			active.postMessage(input);
		} catch {
			stopWorker();
			playback.pause();
			growthFailed = true;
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
		showStudy();
		await tick();
		growthControls?.querySelector('button')?.focus({ preventScroll: true });
	}

	function selectStep(value: string) {
		showStudy();
		demo.selectStep(value);
	}

	const growthLabel = $derived(
		growthFailed
			? 'Retry growth'
			: playback.snapshot.playing
				? 'Pause'
				: growthActive && !playback.snapshot.ended
					? 'Resume'
					: 'Grow city'
	);
	const growthFit = $derived(
		growthActive &&
			readCityFit(
				growthRelief,
				undefined,
				cityNumber(query, 'width') ?? growthExtentM * cityGrowthFrameShare,
				[cityNumber(query, 'x') ?? 0, cityNumber(query, 'y') ?? 0]
			)
	);

	$effect(() => {
		const current = demo;
		untrack(() => current.session.start());
		return () => {
			current.close();
			showStudy();
		};
	});

	$effect(() => {
		if (stageMetadata || grown) stageOpened = true;
	});

	function setValue(key: string, value: Input[string]) {
		if (growthActive) showStudy();
		if (shipped && key === 'taper' && typeof value === 'number')
			session.setPresentationInput(key, value);
		else session.setInput({ ...snapshot.input, [key]: value });
	}

	function drawSeed() {
		const { seed } = snapshot.input;
		if (typeof seed !== 'number') return;
		const next = Math.floor(Random.create({ seed }).derive('new-city').number() * 2 ** 32);
		setValue('seed', next);
		const params = new SvelteURLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/city?${params}`), { shallow: true, reset: false, replace: true });
	}

	function reset() {
		showStudy();
		stepControls?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
		demo.reset();
	}

	const groups = $derived(
		readGroups(snapshot.inputs, snapshot.input, setValue, [
			'seed',
			'city',
			...(step === '01' ? ['storeys', 'complexity'] : [])
		]).map((group) => ({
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
	openSections={['Growth', layout, settlement]}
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
			<StageViewer
				drawables={grown ?? frame.drawables}
				year={growthYear}
				view={snapshot.view}
				display={grown ? 'normal' : (stageMetadata?.display ?? 'normal')}
				label={grown
					? shown
						? `City growth in ${shown.year}`
						: 'City growth preview'
					: focusState.active === 'parcels'
						? planLabel
						: (stageMetadata?.label ?? planLabel)}
				landscape
				fit={grown ? growthFit || undefined : fit}
				presentation={grown ? undefined : presentation}
				frameWork={playback.work}
				onUnavailable={() => {
					stageUnavailable = true;
					playback.pause();
				}}
			/>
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
		<SidebarSection value={layout} label={layout}>
			{#if layoutControls}<InspectorControls group={layoutControls} {portalTo} />{/if}
			<Select
				label="Focus"
				items={focusState.items}
				{portalTo}
				bind:value={
					() => focusState.active,
					(value) => {
						if (growthActive) showStudy();
						focus = focusChoices.find((choice) => choice === value);
					}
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
				<ToggleGroup
					label="Profile"
					showLabel
					items={cityProfiles}
					bind:value={
						() => profile,
						(value) => {
							if (growthActive) showStudy();
							profile = value === 'true' ? 'true' : cityProfileDefault;
						}
					}
				/>
			{/if}
		</SidebarSection>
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
