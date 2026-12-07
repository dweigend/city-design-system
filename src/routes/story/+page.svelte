<script lang="ts">
	import { onMount } from 'svelte';
	import type { View, ViewFit } from '../../lib/scene/stage';
	import type { Drawable } from '../../lib/scene/surface';
	import { Button } from '../../lib/ui/button';
	import { Select } from '../../lib/ui/select';
	import { Transport } from '$lib/ui/transport';
	import { createStagePlayback } from '../_inspector/stage-playback.svelte';
	import { ToggleGroup } from '../../lib/ui/toggle-group';
	import ChapterHeader from '../ChapterHeader.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { chapterAt } from '../chapters';
	import {
		defaultSeed,
		foundingYear,
		handoverYear,
		milestones,
		nextStorySeed,
		presets,
		type StorySetup,
		type readStoryHandover
	} from './growth';
	import {
		createStoryTimeline,
		styleStoryPart,
		type Dissection,
		type StoryFrame,
		type StoryReply,
		type StoryRequest
	} from './timeline';
	import { formatStoryYear, geologicalEpochs, valleyTimeline } from './epochs';

	const chapter = chapterAt('/story');
	const presetItems = Object.entries(presets).map(([value, { label }]) => ({ value, label }));
	const planItems = [
		{ value: 'organic', label: 'Organic' },
		{ value: 'square', label: 'Square' },
		{ value: 'hex', label: 'Hex' }
	];
	const dissectionItems = [
		{ value: 'assembled', label: 'Assembled' },
		{ value: 'explode', label: 'Explode' },
		{ value: 'section', label: 'Section' },
		{ value: 'transparency', label: 'Transparency' }
	];
	const eventIntervalS = 0.18;
	const preludeLength = geologicalEpochs.length;
	const empty: readonly Drawable[] = [];

	let setup = $state.raw<StorySetup>({
		seed: defaultSeed,
		preset: 'handover',
		planFamily: 'organic'
	});
	let timeline = createStoryTimeline(0);
	let requestId = 0;
	let worker: Worker | undefined;
	let autoHandover = true;
	let stageUnavailable = $state(false);
	let firstDrawn = false;
	let shown = $state.raw<StoryFrame>();
	let retained = $state.raw<readonly Drawable[]>(empty);
	let valleyFit = $state.raw<ViewFit>();
	let fit = $state.raw<ViewFit>();
	let limit = $state(0);
	let readyYears = $state.raw<readonly number[]>([]);
	let handover = $state.raw<ReturnType<typeof readStoryHandover>>();
	let failed = $state(false);
	let dissection = $state<Dissection>('assembled');
	let view = $state<View>('iso');

	const playback = createStagePlayback(
		eventIntervalS,
		(index) => {
			shown = readFrame(index) ?? shown;
		},
		(index) => {
			const marks = valleyTimeline.marks;
			return index < preludeLength
				? eventIntervalS / (marks[index + 1].timeS - marks[index].timeS)
				: 1;
		}
	);

	const year = $derived(shown?.year ?? foundingYear);
	const dateLabel = $derived(formatStoryYear(year));
	const epoch = $derived(geologicalEpochs.find((mark) => mark.year === year));
	// Keep the cursor on its frame as earlier epochs extend the scrubber range.
	const firstPosition = $derived(
		geologicalEpochs.findLastIndex(({ year }) => !readyYears.includes(year)) + 1
	);
	const position = $derived(playback.snapshot.index);
	const lastPosition = $derived(preludeLength + Math.max(0, limit - 1));
	const settledMilestone = $derived(
		shown && readyYears.length
			? milestones.find(({ year: target }) => timeline.checkpoints.get(target) === shown)
			: undefined
	);
	const milestone = $derived(epoch?.label ?? settledMilestone?.label);
	const handoverSettled = $derived(
		Boolean(handover && shown && timeline.checkpoints.get(handoverYear) === shown)
	);
	const dates = $derived(
		milestones.map(({ year }) => ({
			value: String(year),
			label: String(year),
			disabled: !readyYears.includes(year)
		}))
	);
	const geologicalDates = $derived(
		geologicalEpochs.map(({ year, label }) => ({
			value: String(year),
			label: `${formatStoryYear(year)} · ${label}`,
			disabled: !readyYears.includes(year)
		}))
	);
	const sectionSubject = $derived(dissection === 'section' ? shown?.subject : undefined);
	const sectionY = $derived(dissection === 'section' ? shown?.cutY : undefined);
	const drawables = $derived.by(() => {
		const mode = dissection;
		const subject = sectionSubject;
		const cutY = sectionY;
		return retained.map((drawable, index) =>
			styleStoryPart({ ...timeline.parts[timeline.sources[index]], drawable }, mode, subject, cutY)
		);
	});
	const stageFit = $derived(
		shown?.epoch
			? valleyFit
			: dissection === 'transparency'
				? (shown?.serviceFit ?? fit)
				: dissection === 'assembled'
					? fit
					: (shown?.detailFit ?? fit)
	);

	function closeWorker() {
		worker?.terminate();
		worker = undefined;
	}

	function selectHandover() {
		const final = timeline.checkpoints.get(handoverYear);
		if (autoHandover && firstDrawn && final) {
			autoHandover = false;
			seek(final);
		}
	}

	function onRender(rendered: readonly Drawable[]) {
		if (firstDrawn || !shown || rendered !== drawables) return;
		allowHandover();
	}

	function markUnavailable() {
		stageUnavailable = true;
		playback.pause();
		allowHandover();
	}

	function allowHandover() {
		firstDrawn = true;
		selectHandover();
	}

	function frameAt(targetCount: number) {
		if (handover && targetCount >= limit) {
			const final = timeline.checkpoints.get(handoverYear);
			if (final) return final;
		}
		for (const checkpoint of timeline.checkpoints.values()) {
			if (!checkpoint.epoch && checkpoint.eventCount === targetCount) return checkpoint;
		}
		return (
			timeline.events[targetCount - 1] ??
			(limit === 0 ? timeline.checkpoints.get(foundingYear) : undefined)
		);
	}

	function readFrame(index: number) {
		const early = geologicalEpochs[index];
		return early ? timeline.checkpoints.get(early.year) : frameAt(index - preludeLength + 1);
	}

	function framePosition(frame: StoryFrame) {
		if (frame.epoch) return geologicalEpochs.findIndex(({ year }) => year === frame.year);
		return preludeLength + Math.max(0, frame.eventCount - 1);
	}

	function start(next: StorySetup, autoSelect = false) {
		closeWorker();
		setup = next;
		autoHandover = autoSelect;
		firstDrawn = stageUnavailable;
		playback.reset(false);
		failed = false;
		limit = 0;
		handover = undefined;
		readyYears = [];
		shown = undefined;
		retained = empty;
		fit = undefined;
		valleyFit = undefined;
		timeline = createStoryTimeline(++requestId);
		let active: Worker;
		try {
			active = new Worker(new URL('./valley.worker.ts', import.meta.url), { type: 'module' });
		} catch {
			failed = true;
			return;
		}
		worker = active;
		const request: StoryRequest = { requestId, setup: next };

		function fail() {
			if (worker !== active) return;
			failed = true;
			playback.pause();
			closeWorker();
		}

		active.onmessage = ({ data }: MessageEvent<StoryReply>) => {
			if (worker !== active || !timeline.accepts(data)) return;
			if (data.kind === 'error') return fail();
			timeline.append(data);
			if (data.changes.length) retained = timeline.drawables.slice();
			limit = timeline.events.length;
			if (data.fit) fit = data.fit;
			if (data.valleyFit) valleyFit = data.valleyFit;
			if (data.handover) handover = data.handover;
			playback.setAvailable(lastPosition + 1, Boolean(data.handover));
			if (data.checkpoint) {
				readyYears = [...timeline.checkpoints.keys()];
				if (!shown && !data.checkpoint.epoch) seek(data.checkpoint, true);
				selectHandover();
			}
			if (data.handover) {
				if (playback.snapshot.ended && shown?.eventCount === limit) shown = frameAt(limit);
				selectHandover();
				closeWorker();
			}
		};
		active.onerror = fail;
		active.onmessageerror = fail;
		active.postMessage(request);
	}

	onMount(() => {
		start(setup, true);
		return closeWorker;
	});

	function seek(frame?: StoryFrame, keepAuto = false) {
		if (!frame) return;
		if (!keepAuto) autoHandover = false;
		playback.seek(framePosition(frame));
		shown = frame;
	}

	function play() {
		autoHandover = false;
		playback.play();
	}

	function showAt(timeS: number) {
		const next = firstPosition + Math.round(timeS / eventIntervalS);
		seek(readFrame(next));
	}

	function readScrubYear(timeS: number) {
		const sample = readFrame(firstPosition + Math.round(timeS / eventIntervalS));
		return sample ? formatStoryYear(sample.year) : dateLabel;
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} lead={chapter.lead} />

<DemoShell heroLabel="Valley through time" bind:view openSections={['timeline', 'setup']}>
	{#snippet primary(portalTo)}
		<div class="sidebar-field">
			<Select
				label="Dissection"
				items={dissectionItems}
				bind:value={() => dissection, (value) => (dissection = value as Dissection)}
				{portalTo}
			/>
			{#if !shown?.epoch && dissection === 'transparency' && shown?.serviceFit}
				<p class="small">Water service visible</p>
			{/if}
		</div>
	{/snippet}
	{#snippet stage()}
		<StageViewer
			{drawables}
			year={shown?.time}
			fit={stageFit}
			display={!shown?.epoch && dissection === 'transparency' ? 'transparency' : 'normal'}
			{view}
			landscape
			{onRender}
			onUnavailable={markUnavailable}
			frameWork={playback.work}
			label={`River valley in ${dateLabel}${milestone ? ' · ' + milestone : ''}`}
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="timeline" label="Timeline">
			<p class="story-date" role="status" aria-live={playback.snapshot.playing ? 'off' : 'polite'}>
				{#if shown}
					<strong>{dateLabel}</strong>
					{milestone ?? ''}
				{:else if failed}
					Select New City to retry.
				{:else}
					Surveying the valley…
				{/if}
			</p>
			<ToggleGroup
				label="Valley year"
				items={dates}
				bind:value={
					() => (settledMilestone ? String(year) : ''),
					(value) => seek(timeline.checkpoints.get(Number(value)))
				}
			/>
			<Select
				label="Geological epoch"
				items={geologicalDates}
				bind:value={
					() => (epoch ? String(epoch.year) : ''),
					(value) => seek(timeline.checkpoints.get(Number(value)))
				}
				{portalTo}
			/>
			{#if shown && lastPosition > firstPosition}
				<Transport
					label="Valley playback"
					scrubLabel="Scrub events"
					playing={playback.snapshot.playing}
					disabled={stageUnavailable || failed}
					timeS={(position - firstPosition) * eventIntervalS}
					durationS={(lastPosition - firstPosition) * eventIntervalS}
					stepS={eventIntervalS}
					formatTime={readScrubYear}
					onPlay={play}
					onPause={() => playback.pause()}
					onSeek={showAt}
				/>
				<div class="cluster sidebar-row">
					<Button
						label="Back"
						ariaLabel="Step backward"
						disabled={position <= firstPosition}
						onclick={() => seek(readFrame(position - 1))}
					/>
					<Button
						label="Next"
						ariaLabel="Step forward"
						disabled={position >= lastPosition}
						onclick={() => seek(readFrame(position + 1))}
					/>
				</div>
			{/if}
			{#if handoverSettled && handover}
				<p class="small">
					Sandbox handover · {handover.buildings} buildings · {handover.publicAssets} public assets ·
					{handover.placements}
					editable placements
				</p>
			{/if}
			{#if failed && shown}
				<p class="small" role="alert">
					The timeline could not finish. Select New City to try again.
				</p>
			{/if}
		</SidebarSection>
		<SidebarSection value="setup" label="City setup">
			<span class="small story-seed">Seed {setup.seed}</span>
			<Select
				label="Scale"
				items={presetItems}
				bind:value={
					() => setup.preset,
					(value) => {
						if (value !== setup.preset)
							start({ ...setup, preset: value as StorySetup['preset'] }, true);
					}
				}
				{portalTo}
			/>
			<Select
				label="Plan family"
				items={planItems}
				bind:value={
					() => setup.planFamily,
					(value) => {
						if (value !== setup.planFamily)
							start({ ...setup, planFamily: value as StorySetup['planFamily'] }, true);
					}
				}
				{portalTo}
			/>
			<Button
				label="New City"
				onclick={() => start({ ...setup, seed: nextStorySeed(setup.seed) })}
			/>
		</SidebarSection>
	{/snippet}
</DemoShell>
