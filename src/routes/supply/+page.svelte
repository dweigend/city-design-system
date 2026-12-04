<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { defaults } from '../../config/supply-loop';
	import { Random } from '../../lib/core/random';
	import { readScore, type ScoreObservation } from '../../lib/domain/motion-score';
	import { cityFocusPreset } from '../../lib/scene/city-volume-projection';
	import {
		createMotionPlayer,
		planMotion,
		type MotionPlayer,
		type MotionPlayerState
	} from '../../lib/scene/motion-projection';
	import type { View } from '../../lib/scene/stage';
	import { Button } from '../../lib/ui/button';
	import { ToggleGroup } from '../../lib/ui/toggle-group';
	import { Transport } from '../../lib/ui/transport';
	import { readCitySeed } from '../../lib/world/city-site';
	import ChapterHeader from '../ChapterHeader.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import StageViewer from '../StageViewer.svelte';
	import { readBaseCity } from '../_base-city/base-city';
	import { chapterAt } from '../chapters';
	import { buildSupplyLoop, type SupplyLayer, type SupplyLoop } from './day-loop';
	import { layerPresentation } from './layered';
	import { readSupplyTimeline, supplySchedule } from './timeline';

	const chapter = chapterAt('/supply');
	const layers = [
		{ value: 'all', label: 'Both' },
		{ value: 'water', label: 'Water' },
		{ value: 'power', label: 'Power' }
	] as const;
	const houseLooks = [
		{ value: 'glass', label: 'Glass' },
		{ value: 'solid', label: 'Solid' }
	];
	const houseKinds = new Set(['detached', 'block', 'center']);
	const query = $derived(page.url.searchParams);

	const seedText = $derived((page.shallow?.url ?? page.url).searchParams.get('seed'));
	const seed = $derived(readCitySeed(seedText));
	let view = $derived<View>(query.get('view') === 'plan' ? 'plan' : 'iso');
	let layer = $derived<SupplyLayer>(
		layers.find(({ value }) => value === query.get('layer'))?.value ?? 'all'
	);
	let houseLook = $derived(query.get('houses') === 'solid' ? 'solid' : 'glass');

	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	const base = $derived(mounted ? readBaseCity(seed) : undefined);
	const loop = $derived(base && buildSupplyLoop(base));
	const plan = $derived(loop && planMotion(loop.score, loop.drawables, loop.bindings));
	const timeline = $derived(loop ? readSupplyTimeline(loop.score, loop.lanes) : supplySchedule);

	// The player reports readings of the loop it was made for. Until then the picture uses its still.
	let reading = $state.raw<{ loop: SupplyLoop; observation: ScoreObservation }>();
	let transport = $state.raw<{ loop: SupplyLoop; state: MotionPlayerState }>();
	let player: MotionPlayer | undefined;
	let frame = $state<HTMLElement>();
	let resume: { timeS: number; playing: boolean } | undefined;
	let playRequested = false;
	let stageVisible = false;

	const observation = $derived(
		reading && reading.loop === loop
			? reading.observation
			: loop && readScore(loop.score, loop.score.stillShare * loop.score.durationS)
	);
	const status = $derived(transport && transport.loop === loop ? transport.state : undefined);
	const moving = $derived(
		loop && plan && observation && loop.presentParts(plan.project(observation), layer)
	);
	const drawables = $derived(base && loop && [...base.drawables, ...loop.drawables]);
	// Solid houses are the City chapter's own picture; glass shows the conduits behind them.
	const city = $derived(
		base?.present((part) =>
			houseLook === 'glass' && houseKinds.has(part)
				? 'transparent'
				: cityFocusPreset.readFocusLevel('all', part)
		)
	);
	const presentation = $derived(city && moving && layerPresentation(city, moving));
	const fit = $derived(base && loop && base.readFit(view, loop.landmarks));

	$effect(() => {
		const current = loop;
		if (!current) return;
		const created = createMotionPlayer({
			score: current.score,
			onObservation: (next) => (reading = { loop: current, observation: next }),
			onState: (next) => (transport = { loop: current, state: next })
		});
		// A replacement city keeps the shown moment and viewport state.
		created.setVisible(stageVisible);
		if (resume) created.setTime(resume.timeS);
		if (playRequested) created.play();
		else if (resume && !resume.playing) created.pause();
		player = created;
		transport = { loop: current, state: created.read() };
		reading = { loop: current, observation: created.readObservation() };
		return () => {
			const { timeS, playing } = created.read();
			resume = { timeS, playing };
			if (player === created) player = undefined;
			created.delete();
		};
	});

	$effect(() => {
		if (!frame || !loop) return;
		// A stage scrolled out of view requests no frames.
		const watch = new IntersectionObserver((entries) => {
			stageVisible = entries.at(-1)?.isIntersecting ?? false;
			player?.setVisible(stageVisible);
		});
		// The wrapper has no box of its own, so the stage frame inside it is observed.
		watch.observe(frame.firstElementChild ?? frame);
		return () => watch.disconnect();
	});

	const note = $derived(
		status?.reducedMotion && !status.playing
			? 'Motion is reduced on this device. The city rests on one moment; press play to run the day.'
			: undefined
	);

	function drawSeed() {
		const next = Math.floor(Random.create({ seed }).derive('new-city').number() * 2 ** 32);
		const params = new SvelteURLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/supply?${params}`), { shallow: true, reset: false, replace: true });
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader
	number={chapter.number}
	title={chapter.title}
	lead="The same houses and the same lanes, now with what runs through them. One day passes in {defaults.supplyDayS} seconds: rain is held and stored, sunlight is collected, and both come back to every door."
/>

<DemoShell heroLabel="A day of water and power" bind:view>
	{#snippet primary()}
		<Transport
			label="Day of supply"
			playing={status?.playing ?? false}
			timeS={observation?.timeS ?? defaults.supplyStillShare * defaults.supplyDayS}
			durationS={defaults.supplyDayS}
			lanes={timeline.filter(({ kind }) => layer === 'all' || layer === kind)}
			{note}
			onPlay={() => {
				playRequested = true;
				player?.play();
			}}
			onPause={() => {
				playRequested = false;
				player?.pause();
			}}
			onSeek={(timeS: number) => player?.setTime(timeS)}
		/>
		<ToggleGroup label="Systems" items={layers} bind:value={layer} />
		<ToggleGroup label="Houses" items={houseLooks} bind:value={houseLook} />
		<Button label="New city" onclick={drawSeed} />
	{/snippet}
	{#snippet stage()}
		<div class="supply-stage" bind:this={frame}>
			{#if base && drawables}
				<StageViewer
					{drawables}
					{view}
					display="normal"
					label={`A city of ${base.houses.length} houses over one day: rain soaks planted roofs and runs along the lanes into a basin and a cistern, and solar roofs charge a battery that feeds the houses at night`}
					landscape
					interactive
					{presentation}
					{fit}
					frameWork={status?.work}
				/>
			{:else}
				<div class="frame" aria-hidden="true"></div>
			{/if}
		</div>
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<p class="lead">
		These are the {base ? `${base.houses.length} ` : ''}houses of
		<a href={resolve(`/city?seed=${seed}`)}>City</a>
		and the lanes of
		<a href={resolve(`/paths?seed=${seed}`)}>Paths</a>. Supply adds no new ground. It follows the
		lanes, climbs the houses and ends in three stores at the edge of town.
	</p>
	<h2>Water is held before it is used</h2>
	<p>
		Every other house carries a planted roof. When the rain starts, the roofs turn from green to
		blue: they soak first and release slowly, so runoff reaches the lanes late and lasts long after
		the rain has stopped. It runs down a riser on each house and along the lanes to the lowest
		ground, where a basin fills. A valve then drains the basin into the cistern, and in the evening
		the same conduits carry water back to every door. The sponge city is these parts, not a number
		(CITY-10).
	</p>
	<h2>Power follows the sun</h2>
	<p>
		The other houses carry solar roofs. Around midday they light up, pulses travel down to the lanes
		and the battery fills. After sunset the direction turns: the battery empties into the houses
		until morning. Its surface breathes a little faster than the day turns, so the store reads as
		working even when nothing flows (CITY-9).
	</p>
	<h2>One clock</h2>
	<p>
		Nothing here is simulated from frame to frame. Each level and each pulse is read from the time
		on the scrubber, so pausing holds the city still and dragging back returns the same moment. The
		strips under the scrubber are the day's score. The model is built once; a frame only changes how
		its parts are shown. <a href={resolve('/interface/motion')}>Motion</a> explains the system on one
		small district.
	</p>
	<p>
		Materials circulate as well:
		<a href={resolve('/supply/reuse')}>one façade bay from deconstruction to reinstallation</a>.
	</p>
	<p class="small">
		Library modules: <code translate="no">core/playhead</code>,
		<code translate="no">domain/flow-run</code>, <code translate="no">domain/motion-score</code>,
		<code translate="no">scene/motion-projection</code>, <code translate="no">ui/transport</code>.
	</p>
</div>
