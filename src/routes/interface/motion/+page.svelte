<script lang="ts">
	import { onMount } from 'svelte';
	import { readScore, readScoreLane } from '$lib/domain/motion-score';
	import {
		createMotionPlayer,
		planMotion,
		type MotionPlayer,
		type MotionPlayerState,
		type MotionWork
	} from '$lib/scene/motion-projection';
	import { StageView } from '$lib/scene/stage-view';
	import { Transport } from '$lib/ui/transport';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import { buildDistrictLoop } from './district-loop';

	const laneSamples = 120;
	const { score, drawables, bindings, lanes } = buildDistrictLoop();
	const plan = planMotion(score, drawables, bindings);
	const still = readScore(score, score.stillShare * score.durationS);
	const timeline = lanes.map(({ id, tone }) => ({
		id,
		tone,
		label: score.tracks.find((track) => track.id === id)?.label ?? id,
		values: readScoreLane(score, id, laneSamples)
	}));
	const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 });
	const speed = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
	const flows = score.tracks.flatMap((track) =>
		track.kind === 'flow' && !track.id.startsWith('rainfall/') ? [track] : []
	);

	// The server and the first client frame show the still; the player takes over once mounted.
	let observation = $state.raw(still);
	let shown = $state.raw(plan.project(still));
	let transport = $state.raw<MotionPlayerState>();
	let work = $state.raw<MotionWork>();
	let player: MotionPlayer | undefined;
	let frame = $state<HTMLElement>();

	onMount(() => {
		const created = createMotionPlayer({
			score,
			onObservation(next) {
				observation = next;
				shown = plan.project(next);
			},
			onState(next) {
				transport = next;
				work = next.work;
			}
		});
		player = created;
		transport = created.read();
		work = transport.work;
		observation = created.readObservation();
		shown = plan.project(observation);
		// A stage scrolled out of view requests no frames.
		const watch = new IntersectionObserver(([entry]) => created.setVisible(entry.isIntersecting));
		if (frame) watch.observe(frame);
		return () => {
			watch.disconnect();
			created.delete();
		};
	});

	const note = $derived(
		transport?.reducedMotion && !transport.playing
			? 'Motion is reduced on this device. The picture rests on one moment; press play to run it.'
			: undefined
	);
</script>

<svelte:head>
	<title>Motion · City Design System</title>
</svelte:head>

<ChapterHeader
	title="Motion"
	lead="Every moving part reads its state from one clock. Stop the clock and the district holds still; drag it back and the same moment returns."
/>

<section class="stack" aria-labelledby="district-loop">
	<h2 id="district-loop">One district, one loop</h2>
	<p>
		Rain falls on the roof and runs down the gutter into the basin. When the rain ends a valve opens
		and the basin drains into the cistern, which supplies the house all day. The sun charges the
		battery, the battery feeds the house, and the lift makes two trips. The whole day lasts
		{score.durationS} seconds and then begins again without a seam.
	</p>
	<div class="motion-demo">
		<div bind:this={frame}>
			<StageView
				drawables={shown}
				view="iso"
				display="normal"
				label="A district model in which rain fills a basin, pulses of water and power travel along conduits, a cistern and a battery fill and empty, and a lift rises"
				frameWork={work}
			/>
		</div>
		<Transport
			label="District loop"
			playing={transport?.playing ?? false}
			timeS={observation.timeS}
			durationS={score.durationS}
			lanes={timeline}
			{note}
			onPlay={() => player?.play()}
			onPause={() => player?.pause()}
			onSeek={(timeS: number) => player?.setTime(timeS)}
		/>
		<dl class="motion-readings data">
			<div>
				<dt>Basin</dt>
				<dd>{percent.format(observation.values.basin)}</dd>
			</div>
			<div>
				<dt>Cistern</dt>
				<dd>{percent.format(observation.values.cistern)}</dd>
			</div>
			<div>
				<dt>Battery</dt>
				<dd>{percent.format(observation.values.charge)}</dd>
			</div>
			{#each flows as flow (flow.id)}
				<div>
					<dt>{flow.label}</dt>
					<dd>{speed.format(flow.speedMPerS)} m/s</dd>
				</div>
			{/each}
		</dl>
	</div>
</section>

<section class="stack" aria-labelledby="motion-score">
	<h2 id="motion-score">The score</h2>
	<p>
		The strips under the scrubber are the score. Each strip is one track across the day: a
		<em>cycle</em> track is a single number that rises and falls, such as the level of the basin,
		and a <em>flow</em> track sends pulses along a conduit, drawn where each pulse leaves its source.
		A flow can listen to a cycle. The drain pulses only while the valve is open, and the rain strokes
		fall only while it rains.
	</p>
	<p>
		Every track repeats a whole number of times per loop, so the last moment of the day meets the
		first. Nothing is remembered between frames. The picture at second nine is computed from the
		number nine alone, which is why pausing, scrubbing and replaying always agree.
	</p>
</section>

<section class="stack" aria-labelledby="motion-channels">
	<h2 id="motion-channels">What a track can move</h2>
	<p>
		A binding connects a track to one property of a part. The geometry is built once; a frame only
		changes how it is shown, so a phone redraws the same model with new numbers.
	</p>
	<table aria-labelledby="motion-channels">
		<thead>
			<tr>
				<th scope="col">Channel</th>
				<th scope="col">Changes</th>
				<th scope="col">In this model</th>
				<th scope="col">Elsewhere in the city</th>
			</tr>
		</thead>
		<tbody>
			<tr>
				<th scope="row"><code>fill</code></th>
				<td>Height above a base</td>
				<td>Basin, cistern, battery</td>
				<td>Reservoirs, silos, flood levels</td>
			</tr>
			<tr>
				<th scope="row"><code>flow</code></th>
				<td>Color and swell of the segments of a run</td>
				<td>Gutter, drain, supply, power, rain</td>
				<td>People on skywalks, trains on a line, water in a river</td>
			</tr>
			<tr>
				<th scope="row"><code>glow</code></th>
				<td>Color toward a second tone</td>
				<td>Wet roof, sunlit panel, breathing battery</td>
				<td>Lit windows, active workshops</td>
			</tr>
			<tr>
				<th scope="row"><code>lift</code></th>
				<td>Height of a whole part</td>
				<td>Lift cab</td>
				<td>Cranes, exploded views</td>
			</tr>
			<tr>
				<th scope="row"><code>reveal</code></th>
				<td>A cut that travels through a part</td>
				<td>Not used</td>
				<td>A house rising storey by storey, a district growing along its street</td>
			</tr>
			<tr>
				<th scope="row"><code>fade</code>, <code>warp</code></th>
				<td>Opacity, horizontal sway</td>
				<td>Not used</td>
				<td>Ghosted stock, trees in wind</td>
			</tr>
		</tbody>
	</table>
	<p class="small">
		Library modules: <code>core/time-curve</code>, <code>core/playhead</code>,
		<code>domain/flow-run</code>, <code>domain/motion-score</code>,
		<code>scene/motion-projection</code>, <code>ui/transport</code>.
	</p>
</section>
